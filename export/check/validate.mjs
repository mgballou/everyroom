// node check/validate.mjs FILE.glb ... : runs Khronos's own glTF validator
import { readFile } from "node:fs/promises";
import validator from "gltf-validator";

for (const file of process.argv.slice(2)) {
  const { issues, info } = await validator.validateBytes(new Uint8Array(await readFile(file)));
  console.log(`${file}: ${issues.numErrors} errors, ${issues.numWarnings} warnings, ${issues.numInfos} notes; ${info.drawCallCount} draws, ${info.totalTriangleCount} triangles, ${info.materialCount} materials`);
  for (const m of issues.messages.slice(0, 5)) console.log(`  ${m.code}: ${m.message} ${m.pointer}`);
  if (issues.numErrors) process.exitCode = 1;
}
