// Mesmos testes com o aparelho em três fusos: o resultado não pode depender do relógio de quem usa.
import { spawnSync } from "node:child_process";
let erro = 0;
for (const TZ of ["America/Sao_Paulo", "UTC", "Asia/Tokyo"]) {
  console.log(`\n== Fuso do aparelho: ${TZ}`);
  erro |= spawnSync(process.execPath, ["--test", "tests/datas.test.mts", "tests/listas.test.mts"], { stdio: "inherit", env: { ...process.env, TZ } }).status ?? 1;
}
process.exit(erro ? 1 : 0);
