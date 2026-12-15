import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, posix, win32 } from "node:path";
import { test } from "node:test";
import localAccounts, { outsideWorkspace, privateWindowsAcl } from "../dev/localAccounts.mjs";

test("solo se admiten rutas externas al repositorio en POSIX y Windows", () => {
  for (const [path, root] of [[posix, "/proyectos/SIGAT"], [win32, "C:\\proyectos\\SIGAT"]]) {
    assert.equal(outsideWorkspace(root, root, path), false);
    assert.equal(outsideWorkspace(root, path.join(root, "..privado", "a.json"), path), false);
    assert.equal(outsideWorkspace(root, path.join(root, "..", "SIGAT local", "a.json"), path), true);
  }
  assert.equal(outsideWorkspace("C:/SIGAT", "c:/sigat/frontend/a.json", win32), false);
  assert.equal(outsideWorkspace("C:/SIGAT", "D:/privado/a.json", win32), true);
});

test("una ACL de Windows debe ser privada y pertenecer al usuario actual", () => {
  const user = "S-1-5-21-1-2-3-1001";
  const acl = { user, owner: user, allowed: [user] };
  assert.ok(privateWindowsAcl(acl));
  assert.ok(privateWindowsAcl({ ...acl, allowed: [user, "S-1-5-18", "S-1-5-32-544"] }));
  assert.equal(privateWindowsAcl({ ...acl, owner: "S-1-5-18" }), false);
  for (const allowed of [null, [], [user, "S-1-1-0"], [user, "S-1-5-32-545"], [user, user + "0"]]) {
    assert.equal(privateWindowsAcl({ ...acl, allowed }), false);
  }
});

test("el acceso local conserva los controles de servidor, petición y permisos", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "sigat-local-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = join(dir, "repo", "frontend");
  await mkdir(root, { recursive: true });
  const file = join(dir, "externo [prueba].json");
  await writeFile(file, "[]", { mode: 0o600 });
  const windows = process.platform === "win32";
  if (windows) {
    const identity = execFileSync("whoami.exe", ["/user", "/fo", "csv", "/nh"], { encoding: "utf8" });
    const sid = identity.match(/S-1-[0-9-]+/)[0];
    execFileSync("icacls.exe", [file, "/inheritance:r", "/grant:r", `*${sid}:F`]);
  }
  const previous = process.env.SIGAT_LOCAL_ACCOUNTS_FILE;
  t.after(() => {
    if (previous === undefined) delete process.env.SIGAT_LOCAL_ACCOUNTS_FILE;
    else process.env.SIGAT_LOCAL_ACCOUNTS_FILE = previous;
  });
  process.env.SIGAT_LOCAL_ACCOUNTS_FILE = file;
  function configure(host, mode = "development") {
    let handler;
    localAccounts().configureServer({
      config: { mode, root, envDir: root, server: { host } },
      middlewares: { use: (_, callback) => { handler = callback; } },
    });
    return handler;
  }
  assert.equal(configure("0.0.0.0"), undefined);
  assert.equal(configure("localhost", "production"), undefined);
  const handler = configure("127.0.0.1");
  const headers = { host: "localhost:5173", "x-sigat-local-login": "1" };
  async function status(overrides = {}) {
    let code;
    await handler({ method: "GET", socket: { remoteAddress: "127.0.0.1" }, headers, ...overrides }, {
      setHeader() {}, writeHead(value) { code = value; return this; }, end() {},
    });
    return code;
  }
  assert.equal(await status(), 200);
  assert.equal(await status({ method: "POST" }), 404);
  assert.equal(await status({ headers: { host: headers.host } }), 404);
  assert.equal(await status({ headers: { ...headers, origin: "https://example.org" } }), 404);
  assert.equal(await status({ socket: { remoteAddress: "192.0.2.1" } }), 404);
  if (windows) execFileSync("icacls.exe", [file, "/grant", "*S-1-1-0:R"]);
  else await chmod(file, 0o640);
  assert.equal(await status(), 404);
  if (windows) return; // Crear enlaces simbólicos puede requerir privilegios adicionales.
  const internal = join(root, "interno.json");
  await writeFile(internal, "[]", { mode: 0o600 });
  await rm(file);
  await symlink(internal, file);
  assert.equal(await status(), 404);
});
