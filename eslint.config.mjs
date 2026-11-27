import next from "eslint-config-next";

export default [
  ...next,
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "out/**",
      "next-env.d.ts",
      "tsconfig.tsbuildinfo",
    ],
  },
  {
    rules: {
      // The Web Speech API and a few third-party callbacks are not typed.
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
];
