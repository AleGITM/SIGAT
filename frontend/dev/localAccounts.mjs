import { execFile } from "node:child_process";
import { readFile, realpath, stat } from "node:fs/promises";
import paths from "node:path";
import { promisify } from "node:util";
import { loadEnv } from "vite";

const run = promisify(execFile);

export function outsideWorkspace(workspace, file, path = paths) {
  const relative = path.relative(workspace, file);
  // En Windows, relative devuelve una ruta absoluta si cambia la unidad.
  return relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative);
}

export function privateWindowsAcl({ user, owner, allowed }) {
  if (!user || owner !== user || !Array.isArray(allowed) || !allowed.includes(user)) return false;
  // SID independientes del idioma de Windows: usuario, SYSTEM y Administradores locales.
  const trusted = new Set([user, "S-1-5-18", "S-1-5-32-544"]);
  return allowed.every((sid) => trusted.has(sid));
}

async function privateFile(file) {
  const info = await stat(file);
  if (!info.isFile()) return false;
  if (process.platform !== "win32") return (info.mode & 0o077) === 0;

  // Los bits POSIX de Node no representan los permisos de Windows. Consultar
  // también las entradas heredadas sin pasar la ruta como código ni leer el JSON.
  const shell = paths.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const command = `
    $ErrorActionPreference = 'Stop'
    $acl = [System.IO.File]::GetAccessControl($env:SIGAT_LOCAL_ACCOUNTS_FILE)
    $descriptor = [System.Security.AccessControl.RawSecurityDescriptor]::new($acl.GetSecurityDescriptorBinaryForm(), 0)
    if ($null -eq $descriptor.DiscretionaryAcl) { exit 1 }
    $allowed = foreach ($entry in $descriptor.DiscretionaryAcl) {
      if ($entry.AceType -eq 'AccessAllowed') { $entry.SecurityIdentifier.Value }
      elseif ($entry.AceType -ne 'AccessDenied') { exit 1 }
    }
    @{
      user = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
      owner = $descriptor.Owner.Value
      allowed = @($allowed)
    } | ConvertTo-Json -Compress
  `;
  const { stdout } = await run(shell, ["-NoProfile", "-NonInteractive", "-Command", command], {
    env: { ...process.env, SIGAT_LOCAL_ACCOUNTS_FILE: file }, windowsHide: true, timeout: 5000,
  });
  return privateWindowsAcl(JSON.parse(stdout));
}

const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/;
const loopback = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const roles = new Set(["administrador", "consultor", "funcionario"]);

export default function localAccounts() {
  return {
    name: "sigat-local-accounts",
    apply: "serve",
    configureServer(server) {
      const { envDir, mode, isProduction, root } = server.config;
      if (mode !== "development" || isProduction || !["127.0.0.1", "localhost", "::1"].includes(server.config.server.host)) return;
      const { SIGAT_LOCAL_ACCOUNTS_FILE: file } = loadEnv(mode, envDir, "SIGAT_LOCAL_ACCOUNTS_FILE");
      if (!file || !paths.isAbsolute(file)) return;

      server.middlewares.use("/__sigat/cuentas-locales", async (request, response) => {
        response.setHeader("Cache-Control", "no-store");
        const { host, origin } = request.headers;
        if (request.method !== "GET" || !localHost.test(host) || !loopback.has(request.socket.remoteAddress)
          || request.headers["x-sigat-local-login"] !== "1"
          || (origin && origin !== `http://${host}` && origin !== `https://${host}`)) {
          response.writeHead(404).end();
          return;
        }
        let accounts;
        try {
          const path = await realpath(file);
          const workspace = await realpath(paths.dirname(root));
          if (!outsideWorkspace(workspace, path) || !(await privateFile(path))) throw new Error();
          const source = JSON.parse(await readFile(path, "utf8"));
          if (!Array.isArray(source)) throw new Error();
          accounts = source.map(({ name, role, email, password }) => {
            if (!roles.has(role) || [name, email, password].some((value) => typeof value !== "string" || !value.trim())) {
              throw new Error();
            }
            return { name, role, email, password };
          });
        } catch {
          response.writeHead(404).end();
          return;
        }
        response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify(accounts));
      });
    },
  };
}
