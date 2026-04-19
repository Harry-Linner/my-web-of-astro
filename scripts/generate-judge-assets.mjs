import { createWriteStream } from "node:fs";
import { promises as fs } from "node:fs";
import path from "node:path";
import process from "node:process";
import YAML from "yaml";
import yazl from "yazl";

const rootDir = process.cwd();
const questionsDir = path.join(rootDir, "src", "data", "questions");
const packSourcesDir = path.join(rootDir, "src", "data", "judge-packs");
const publicDir = path.join(rootDir, "public");
const outputRoot = path.join(publicDir, "judgeapp");
const manifestsRoot = path.join(outputRoot, "manifests");
const packsRoot = path.join(outputRoot, "packs");
const downloadsRoot = path.join(outputRoot, "downloads");
const catalogPath = path.join(outputRoot, "catalog.json");

await fs.rm(outputRoot, { recursive: true, force: true });
await fs.mkdir(manifestsRoot, { recursive: true });
await fs.mkdir(packsRoot, { recursive: true });
await fs.mkdir(downloadsRoot, { recursive: true });

const questionFiles = await collectQuestionFiles(questionsDir);
const questions = [];

for (const filePath of questionFiles) {
  const question = await loadQuestionFile(filePath);
  if (!question) continue;
  questions.push(question);
}

const packSources = new Map();
const manifestEntries = [];

for (const question of questions) {
  if (question.data.kind === "choice") {
    continue;
  }

  const manifest = buildJudgeManifest(question);
  const manifestDir = path.join(
    manifestsRoot,
    manifest.questionId,
    String(manifest.version)
  );
  await fs.mkdir(manifestDir, { recursive: true });
  await fs.writeFile(
    path.join(manifestDir, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
    "utf8"
  );

  manifestEntries.push({
    questionId: manifest.questionId,
    version: manifest.version,
    path: toPublicPath(path.join(manifestDir, "manifest.json")),
  });

  if (question.data.judgePack?.id) {
    const version = question.data.judgePack.version ?? 1;
    const key = `${question.data.judgePack.id}@${version}`;
    if (!packSources.has(key)) {
      packSources.set(key, {
        id: question.data.judgePack.id,
        version,
        question,
      });
    }
  }
}

const packEntries = [];
for (const source of packSources.values()) {
  const pack = await buildPack(source.id, source.version, source.question, packSourcesDir);
  const packDir = path.join(packsRoot, source.id, String(source.version));
  await fs.mkdir(packDir, { recursive: true });
  const zipPath = path.join(packDir, "pack.zip");
  await writeZip(zipPath, pack);
  await writeDownloadFiles(downloadsRoot, source.id, source.version, pack);

  packEntries.push({
    id: source.id,
    version: source.version,
    caseCount: pack.manifest.caseCount,
    path: toPublicPath(zipPath),
  });
}

await fs.writeFile(
  catalogPath,
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      manifests: manifestEntries,
      packs: packEntries,
    },
    null,
    2
  ) + "\n",
  "utf8"
);

console.log(
  `Generated ${manifestEntries.length} judge manifests and ${packEntries.length} judge packs in ${toPublicPath(outputRoot)}`
);

async function collectQuestionFiles(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const fullPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      files.push(...(await collectQuestionFiles(fullPath)));
      continue;
    }

    if (!/\.(yaml|yml|json)$/i.test(entry.name)) continue;
    files.push(fullPath);
  }

  files.sort();
  return files;
}

async function loadQuestionFile(filePath) {
  const raw = await fs.readFile(filePath, "utf8");
  const parsed =
    path.extname(filePath).toLowerCase() === ".json"
      ? JSON.parse(raw)
      : YAML.parse(raw);

  if (!parsed || typeof parsed !== "object") {
    return null;
  }

  return {
    id: path.basename(filePath, path.extname(filePath)),
    filePath,
    data: parsed,
  };
}

function buildJudgeManifest(question) {
  const { id, data } = question;
  const questionId = id;
  const version = 1;
  const defaultLanguage =
    data.defaultLanguage ??
    (Array.isArray(data.languages) && data.languages.length > 0
      ? data.languages[0]
      : data.language);
  const languages = Array.isArray(data.languages) ? data.languages : [data.language];
  const judgePack = data.judgePack?.id
    ? {
        id: data.judgePack.id,
        version: data.judgePack.version ?? 1,
        url: `/judgeapp/packs/${data.judgePack.id}/${data.judgePack.version ?? 1}/pack.zip`,
      }
    : undefined;

  const base = {
    questionId,
    version,
    kind: data.kind,
    languages,
    defaultLanguage,
    timeLimitMs: data.timeLimitMs ?? 2000,
    memoryLimitMb: data.memoryLimitMb ?? 128,
    checker: {
      mode: "normalized-text",
    },
    judgePack,
  };

  if (data.kind === "code") {
    return base;
  }

  if (data.kind === "function") {
    return {
      ...base,
      assembly: {
        visibleMode: "user-code",
        hiddenPrefix: data.hiddenPrefix ?? {},
        hiddenSuffix: data.hiddenSuffix ?? {},
      },
    };
  }

  if (data.kind === "fillblank") {
    return {
      ...base,
      assembly: {
        template: data.assemblyTemplate,
        blankOrder: Array.isArray(data.blanks)
          ? data.blanks.map(blank => blank.id)
          : [],
      },
    };
  }

  return base;
}

async function buildPack(packId, version, question, packSourceRoot) {
  const sourceCases = await collectSourcePackCases(packId, packSourceRoot);
  const cases = sourceCases.length > 0 ? sourceCases : buildSampleCases(question.data.samples);

  if (cases.length === 0) {
    throw new Error(`No cases found for judge pack ${packId}@${version}`);
  }

  const manifest = {
    id: packId,
    version,
    caseCount: cases.length,
    checker: {
      mode: "normalized-text",
    },
    files: cases.map(testCase => ({
      input: `tests/${testCase.index}.in`,
      output: `tests/${testCase.index}.out`,
    })),
  };

  return {
    manifest,
    cases,
  };
}

async function collectSourcePackCases(packId, packSourceRoot) {
  const packDir = path.join(packSourceRoot, packId);
  const entries = await fs.readdir(packDir, { withFileTypes: true }).catch(error => {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return [];
    }

    throw error;
  });
  const regex = new RegExp(`^${escapeRegExp(packId)}_(\\d+)\\.(in|out)$`);
  const pairs = new Map();

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const match = entry.name.match(regex);
    if (!match) continue;

    const index = Number(match[1]);
    const kind = match[2];
    const filePath = path.join(packDir, entry.name);
    const content = await fs.readFile(filePath, "utf8");

    const pair = pairs.get(index) ?? { index };
    pair[kind] = content;
    pairs.set(index, pair);
  }

  return Array.from(pairs.values())
    .filter(pair => typeof pair.in === "string" && typeof pair.out === "string")
    .sort((left, right) => left.index - right.index)
    .map(pair => ({
      index: pair.index,
      input: pair.in,
      output: pair.out,
    }));
}

async function writeDownloadFiles(downloadsRoot, packId, version, pack) {
  const downloadDir = path.join(downloadsRoot, packId, String(version));
  await fs.mkdir(downloadDir, { recursive: true });

  for (const testCase of pack.cases) {
    await fs.writeFile(path.join(downloadDir, `${testCase.index}.in`), testCase.input, "utf8");
    await fs.writeFile(path.join(downloadDir, `${testCase.index}.out`), testCase.output, "utf8");
  }
}

function buildSampleCases(samples = []) {
  if (!Array.isArray(samples)) return [];

  return samples
    .filter(
      sample =>
        sample &&
        typeof sample === "object" &&
        typeof sample.input === "string" &&
        typeof sample.output === "string"
    )
    .map((sample, index) => ({
      index: index + 1,
      input: sample.input,
      output: sample.output,
    }));
}

async function writeZip(destinationPath, pack) {
  await fs.mkdir(path.dirname(destinationPath), { recursive: true });

  const zipFile = new yazl.ZipFile();
  zipFile.addBuffer(
    Buffer.from(JSON.stringify(pack.manifest, null, 2) + "\n", "utf8"),
    "manifest.json"
  );

  for (const testCase of pack.cases) {
    zipFile.addBuffer(Buffer.from(testCase.input, "utf8"), `tests/${testCase.index}.in`);
    zipFile.addBuffer(Buffer.from(testCase.output, "utf8"), `tests/${testCase.index}.out`);
  }

  await new Promise((resolve, reject) => {
    const output = createWriteStream(destinationPath);
    zipFile.outputStream.pipe(output).on("close", resolve).on("error", reject);
    zipFile.end();
  });
}

function toPublicPath(filePath) {
  return `/${path.relative(publicDir, filePath).split(path.sep).join("/")}`;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
