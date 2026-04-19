import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";
import { SITE } from "@/config";

export const BLOG_PATH = "src/data/blog";
export const QUESTION_PATH = "src/data/questions";

const blog = defineCollection({
  loader: glob({ pattern: "**/[^_]*.{md,mdx}", base: `./${BLOG_PATH}` }),
  schema: ({ image }) =>
    z.object({
      author: z.string().default(SITE.author),
      pubDatetime: z.date(),
      modDatetime: z.date().optional().nullable(),
      title: z.string(),
      featured: z.boolean().optional(),
      draft: z.boolean().optional(),
      tags: z.array(z.string()).default(["others"]),
      ogImage: image().or(z.string()).optional(),
      description: z.string(),
      canonicalURL: z.string().optional(),
      hideEditPost: z.boolean().optional(),
      timezone: z.string().optional(),
    }),
});

const questionBaseSchema = z.object({
  title: z.string(),
  description: z.string().optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).optional(),
  tags: z.array(z.string()).default([]),
  explanation: z.string().optional(),
});

const choiceQuestionSchema = questionBaseSchema.extend({
  kind: z.literal("choice"),
  mode: z.enum(["single", "multiple"]).default("single"),
  question: z.string(),
  options: z
    .array(
      z.object({
        id: z.string(),
        text: z.string(),
        correct: z.boolean(),
      })
    )
    .min(2),
});

const codeQuestionSchema = questionBaseSchema.extend({
  kind: z.literal("code"),
  statement: z.string(),
  languages: z.array(z.enum(["c", "cpp", "python"])).min(1),
  defaultLanguage: z.enum(["c", "cpp", "python"]).optional(),
  timeLimitMs: z.number().int().positive().optional(),
  memoryLimitMb: z.number().int().positive().optional(),
  samples: z
    .array(
      z.object({
        input: z.string(),
        output: z.string(),
        explanation: z.string().optional(),
      })
    )
    .default([]),
  starterCode: z.record(z.enum(["c", "cpp", "python"]), z.string()).default({}),
  publicAssets: z
    .object({
      extraTestsDownload: z.string().optional(),
    })
    .optional(),
  judgePack: z
    .object({
      id: z.string(),
      version: z.number().int().positive().default(1),
    })
    .optional(),
});

const functionQuestionSchema = questionBaseSchema.extend({
  kind: z.literal("function"),
  prompt: z.string().optional(),
  languages: z.array(z.enum(["c", "cpp", "python"])).min(1),
  defaultLanguage: z.enum(["c", "cpp", "python"]).optional(),
  timeLimitMs: z.number().int().positive().optional(),
  memoryLimitMb: z.number().int().positive().optional(),
  visibleTemplate: z.record(z.enum(["c", "cpp", "python"]), z.string()),
  hiddenPrefix: z.record(z.enum(["c", "cpp", "python"]), z.string()).default({}),
  hiddenSuffix: z.record(z.enum(["c", "cpp", "python"]), z.string()).default({}),
  samples: z
    .array(
      z.object({
        input: z.string(),
        output: z.string(),
        explanation: z.string().optional(),
      })
    )
    .default([]),
  judgePack: z
    .object({
      id: z.string(),
      version: z.number().int().positive().default(1),
    })
    .optional(),
});

const fillBlankQuestionSchema = questionBaseSchema.extend({
  kind: z.literal("fillblank"),
  prompt: z.string().optional(),
  language: z.enum(["c", "cpp", "python"]),
  displayTemplate: z.string(),
  assemblyTemplate: z.string(),
  blanks: z.array(
    z.object({
      id: z.string(),
      placeholder: z.string().optional(),
      multiline: z.boolean().optional().default(false),
    })
  ),
  samples: z
    .array(
      z.object({
        input: z.string(),
        output: z.string(),
        explanation: z.string().optional(),
      })
    )
    .default([]),
  judgePack: z
    .object({
      id: z.string(),
      version: z.number().int().positive().default(1),
    })
    .optional(),
});

const questions = defineCollection({
  loader: glob({
    pattern: "**/*.{json,yaml,yml}",
    base: `./${QUESTION_PATH}`,
  }),
  schema: z.discriminatedUnion("kind", [
    choiceQuestionSchema,
    codeQuestionSchema,
    functionQuestionSchema,
    fillBlankQuestionSchema,
  ]),
});

export const collections = { blog, questions };
