import { readFile, realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, relative } from "node:path";
import { loadEnv } from "vite";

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
      if (!file || !isAbsolute(file)) return;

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
          const workspace = await realpath(dirname(root));
          if (!relative(workspace, path).startsWith("../")) throw new Error();
          const info = await stat(path);
          if (!info.isFile() || (info.mode & 0o077) !== 0) throw new Error();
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
