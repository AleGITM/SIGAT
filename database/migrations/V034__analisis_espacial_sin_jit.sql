ALTER FUNCTION sigat_api.medir_superficie(jsonb) SET jit = off;
ALTER FUNCTION sigat_api.analizar_inversiones_espaciales(jsonb,text,bigint,integer,bigint,text) SET jit = off;
ALTER FUNCTION sigat_api.comparar_poligonos(jsonb,text,bigint,integer,bigint,text) SET jit = off;
ALTER FUNCTION sigat_api.pertenencia_espacial(jsonb,boolean,bigint[],bigint[]) SET jit = off;
ALTER FUNCTION sigat_api.inversiones_proximas(float8,float8,float8,text,bigint,integer,bigint,text) SET jit = off;
