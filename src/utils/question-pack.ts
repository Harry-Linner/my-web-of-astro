import type { JudgePackRef } from "./question-types";

export type JudgePackTestCase = {
  index: number;
  input: string;
  output: string;
  inputPath: string;
  outputPath: string;
};

export type JudgePackManifest = {
  id: string;
  version: number;
  tests: JudgePackTestCase[];
};

const QUESTION_PACKS: Record<string, JudgePackManifest> = {
  "sum-pack@1": {
    id: "sum-pack",
    version: 1,
    tests: [
      {
        index: 1,
        input: "3 4\n",
        output: "7\n",
        inputPath: "/judgeapp/downloads/sum-pack/1/1.in",
        outputPath: "/judgeapp/downloads/sum-pack/1/1.out",
      },
      {
        index: 2,
        input: "-2 9\n",
        output: "7\n",
        inputPath: "/judgeapp/downloads/sum-pack/1/2.in",
        outputPath: "/judgeapp/downloads/sum-pack/1/2.out",
      },
      {
        index: 3,
        input: "0 0\n",
        output: "0\n",
        inputPath: "/judgeapp/downloads/sum-pack/1/3.in",
        outputPath: "/judgeapp/downloads/sum-pack/1/3.out",
      },
      {
        index: 4,
        input: "123 456\n",
        output: "579\n",
        inputPath: "/judgeapp/downloads/sum-pack/1/4.in",
        outputPath: "/judgeapp/downloads/sum-pack/1/4.out",
      },
      {
        index: 5,
        input: "2147483647 1\n",
        output: "2147483648\n",
        inputPath: "/judgeapp/downloads/sum-pack/1/5.in",
        outputPath: "/judgeapp/downloads/sum-pack/1/5.out",
      },
    ],
  },
  "add-function-pack@1": {
    id: "add-function-pack",
    version: 1,
    tests: [
      {
        index: 1,
        input: "3 4\n",
        output: "7\n",
        inputPath: "/judgeapp/downloads/add-function-pack/1/1.in",
        outputPath: "/judgeapp/downloads/add-function-pack/1/1.out",
      },
      {
        index: 2,
        input: "-2 9\n",
        output: "7\n",
        inputPath: "/judgeapp/downloads/add-function-pack/1/2.in",
        outputPath: "/judgeapp/downloads/add-function-pack/1/2.out",
      },
      {
        index: 3,
        input: "8 9\n",
        output: "17\n",
        inputPath: "/judgeapp/downloads/add-function-pack/1/3.in",
        outputPath: "/judgeapp/downloads/add-function-pack/1/3.out",
      },
      {
        index: 4,
        input: "-5 -7\n",
        output: "-12\n",
        inputPath: "/judgeapp/downloads/add-function-pack/1/4.in",
        outputPath: "/judgeapp/downloads/add-function-pack/1/4.out",
      },
    ],
  },
  "max-fill-pack@1": {
    id: "max-fill-pack",
    version: 1,
    tests: [
      {
        index: 1,
        input: "3 4\n",
        output: "4\n",
        inputPath: "/judgeapp/downloads/max-fill-pack/1/1.in",
        outputPath: "/judgeapp/downloads/max-fill-pack/1/1.out",
      },
      {
        index: 2,
        input: "10 -2\n",
        output: "10\n",
        inputPath: "/judgeapp/downloads/max-fill-pack/1/2.in",
        outputPath: "/judgeapp/downloads/max-fill-pack/1/2.out",
      },
      {
        index: 3,
        input: "4 4\n",
        output: "4\n",
        inputPath: "/judgeapp/downloads/max-fill-pack/1/3.in",
        outputPath: "/judgeapp/downloads/max-fill-pack/1/3.out",
      },
      {
        index: 4,
        input: "-9 -2\n",
        output: "-2\n",
        inputPath: "/judgeapp/downloads/max-fill-pack/1/4.in",
        outputPath: "/judgeapp/downloads/max-fill-pack/1/4.out",
      },
    ],
  },
};

export function getJudgePackManifest(judgePack?: JudgePackRef) {
  if (!judgePack?.id) return undefined;

  const version = judgePack.version ?? 1;
  return QUESTION_PACKS[`${judgePack.id}@${version}`];
}
