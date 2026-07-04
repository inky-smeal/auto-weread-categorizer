import esbuild from "esbuild";

const prod = process.argv[2] === "production";

esbuild.build({
  entryPoints: ["src/main.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "es2020",
  outfile: "main.js",
  external: ["obsidian"],
  sourcemap: prod ? false : "inline",
  logLevel: "info",
  minify: prod,
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
