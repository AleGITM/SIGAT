import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "./useAuth";
import { PortfolioContext } from "./portfolioState";
import { investments, requestFields } from "../services/investments";
import { submitRequest } from "../services/createOperation";
import { canUseRequests } from "../services/requestRules";

const emptyPortfolio = { recursos: [], proyectos: [], areas: [], zonas: [] };
const requestReuseMs = 5000;
const idleRequests = { solicitudes: [], requestsError: "", requestsLoading: false, requestsAwaitingSync: false };

export default function PortfolioProvider({ children }) {
  const { user, sessionVersion, isSessionUsable } = useAuth();
  const scope = canUseRequests(user) ? `${sessionVersion}/${user.id}/${user.role}/${user.comunaId}` : null;
  const [data, setData] = useState(emptyPortfolio);
  const [portfolioStatus, setPortfolioStatus] = useState({ portfolioLoading: true, portfolioError: "", portfolioAwaitingSync: false });
  const [privateData, setPrivateData] = useState(null);
  const activeScope = useRef(null);
  const publicRead = useRef(null);
  const privateRead = useRef(null);
  const lastRequestRead = useRef(null);
  const refreshPortfolio = useCallback(async (afterWrite = false) => {
    publicRead.current?.abort();
    const controller = new AbortController();
    publicRead.current = controller;
    setPortfolioStatus((previous) => ({ portfolioLoading: true, portfolioError: "",
      portfolioAwaitingSync: afterWrite === true || previous.portfolioAwaitingSync }));
    try {
      const result = await investments.portfolio(controller.signal);
      if (!controller.signal.aborted) {
        setData(result);
        setPortfolioStatus({ portfolioLoading: false, portfolioError: "", portfolioAwaitingSync: false });
      }
    } catch (error) {
      if (!controller.signal.aborted) setPortfolioStatus((previous) => ({ ...previous, portfolioLoading: false, portfolioError: error.message }));
    }
  }, []);
  const refreshRequests = useCallback(({ afterWrite = false, reuseRecent = false } = {}) => {
    if (!scope || activeScope.current !== scope || !isSessionUsable(sessionVersion)) return;
    if (privateRead.current?.scope === scope && !afterWrite) return privateRead.current.promise;
    const recent = lastRequestRead.current;
    if (reuseRecent && recent?.scope === scope && performance.now() - recent.time < requestReuseMs) return;

    privateRead.current?.controller.abort();
    lastRequestRead.current = null;
    const controller = new AbortController();
    setPrivateData((previous) => ({ scope, solicitudes: previous?.scope === scope ? previous.solicitudes : [],
      requestsLoading: true, requestsError: "",
      requestsAwaitingSync: afterWrite || (previous?.scope === scope && previous.requestsAwaitingSync) }));
    const promise = investments.requests(controller.signal).then((solicitudes) => {
      if (!controller.signal.aborted && isSessionUsable(sessionVersion)) {
        lastRequestRead.current = { scope, time: performance.now() };
        setPrivateData({ scope, solicitudes, requestsLoading: false, requestsError: "", requestsAwaitingSync: false });
      }
    }).catch((error) => {
      if (!controller.signal.aborted && isSessionUsable(sessionVersion)) {
        setPrivateData((previous) => ({ ...previous, requestsLoading: false, requestsError: error.message }));
      }
    }).finally(() => {
      if (privateRead.current?.controller === controller) privateRead.current = null;
    });
    privateRead.current = { scope, controller, promise };
    return promise;
  }, [scope, sessionVersion, isSessionUsable]);

  useEffect(() => {
    refreshPortfolio();
    return () => publicRead.current?.abort();
  }, [refreshPortfolio]);
  useEffect(() => {
    activeScope.current = scope;
    if (scope) refreshRequests();
    const onFocus = () => {
      refreshPortfolio();
      refreshRequests({ reuseRecent: true });
    };
    window.addEventListener("focus", onFocus);
    const interval = scope ? window.setInterval(() => {
      if (document.visibilityState === "visible") refreshRequests();
    }, 30_000) : null;
    return () => {
      activeScope.current = null;
      privateRead.current?.controller.abort();
      privateRead.current = null;
      lastRequestRead.current = null;
      window.removeEventListener("focus", onFocus);
      if (interval !== null) window.clearInterval(interval);
    };
  }, [refreshPortfolio, refreshRequests, scope]);

  const checkPrivateSession = useCallback(() => {
    if (activeScope.current !== scope || !scope || !isSessionUsable(sessionVersion)) {
      throw Object.assign(new Error("Verifica tu sesión antes de realizar esta operación."), { status: 401 });
    }
  }, [scope, isSessionUsable, sessionVersion]);
  const markRequestRead = useCallback(async (id) => {
    checkPrivateSession();
    return investments.markRead(id);
  }, [checkPrivateSession]);

  const mutate = (operation, updatePortfolio, updateRequests) => async (...args) => {
    checkPrivateSession();
    const result = await operation(...args);
    if (updatePortfolio) void refreshPortfolio(true);
    if (updateRequests) void refreshRequests({ afterWrite: true });
    return result;
  };
  const sendRequest = mutate(investments.createRequest, false, true);
  const privateView = scope && privateData?.scope === scope ? privateData : { ...idleRequests, requestsLoading: Boolean(scope) };
  return <PortfolioContext.Provider value={{
    ...data, ...portfolioStatus, ...privateView, refreshPortfolio, refreshRequests,
    createRecord: mutate(investments.createRecord, true, false),
    createRequest: (...args) => submitRequest(user.id, requestFields(...args), sendRequest),
    resolveRequest: mutate(investments.resolve, true, true),
    reclassifyRequest: mutate(investments.prioritize, false, true),
    markRequestRead,
    setAreaActive: mutate(investments.setAreaActive, true, false),
  }}>{children}</PortfolioContext.Provider>;
}
