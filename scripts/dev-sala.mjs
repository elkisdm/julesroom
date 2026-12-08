import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { hayEnPath, planSala } from './plan-sala.mjs';

const plan = planSala({
  hayLivekit: hayEnPath('livekit-server', process.env.PATH),
  env: process.env,
});
if (plan.aviso) console.log(plan.aviso);

// No adopta ni termina procesos ajenos. Falla si algún puerto reservado está ocupado.
for (const port of plan.puertos) {
  await new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', () => reject(new Error(`Puerto ${port} ocupado; no se tocó ese proceso.`)));
    s.listen(port, '127.0.0.1', () => s.close(resolve));
  });
}
const hijos = [];
let cerrando = false;
function cerrar(codigo = 0) {
  if (cerrando) return;
  cerrando = true;
  for (const p of hijos) if (p.pid && p.exitCode === null) process.kill(-p.pid, 'SIGTERM');
  process.exitCode = codigo;
}
for (const { cmd, args } of plan.procesos) {
  const hijo = spawn(cmd, args, {
    stdio: 'inherit',
    detached: true,
    env: { ...process.env, ...plan.envWeb },
  });
  hijos.push(hijo);
  hijo.on('error', (e) => {
    console.error(`No se pudo iniciar ${cmd}: ${e.message}`);
    cerrar(1);
  });
  hijo.on('exit', (code) => {
    if (!cerrando) cerrar(code ?? 1);
  });
}
process.on('SIGINT', () => cerrar());
process.on('SIGTERM', () => cerrar());
console.log(`Sala local: ${plan.url} · Ctrl+C cierra solo estos procesos.`);
