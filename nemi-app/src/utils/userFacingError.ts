interface ErrorDetails {
  message: string;
  code: string;
  status?: number;
}

function getErrorDetails(error: unknown): ErrorDetails {
  if (typeof error === 'string') {
    return { message: error, code: '' };
  }
  if (error instanceof Error) {
    return { message: error.message, code: '' };
  }
  if (typeof error !== 'object' || error === null) {
    return { message: '', code: '' };
  }

  const details = error as Record<string, unknown>;
  const status = typeof details.status === 'number'
    ? details.status
    : typeof details.status === 'string' && details.status.trim()
      ? Number(details.status)
      : undefined;
  return {
    message: typeof details.message === 'string' ? details.message : '',
    code: typeof details.code === 'string' ? details.code.toUpperCase() : '',
    ...(status !== undefined && Number.isFinite(status) ? { status } : {}),
  };
}

function esMensajeClaroEnEspanol(message: string): boolean {
  return /^(?:no|el|la|los|las|tu|tus|su|sus|este|esta|estos|estas|se|debes|tienes|falta|selecciona|ingresa|revisa|espera|elige|vuelve|intenta|contacta|pide|servicio)\b/i.test(message.trim());
}

function esTecnico(message: string): boolean {
  return /PGRST\d+|SQLSTATE|row.level security|violates.*constraint|invalid input syntax|duplicate key|relation .* does not exist|column .* does not exist|stack trace|TypeError|ReferenceError|NetworkError|Failed to fetch|\b(?:JWT|PostgREST|RPC)\b/i.test(message)
    || /\b(?:P\d{4}|\d{5}|\d{2}[A-Z]\d{2})\b/.test(message);
}

export function mensajeErrorSencillo(
  error: unknown,
  fallback = 'No se pudo completar la acción. Revisa los datos e inténtalo de nuevo.',
): string {
  const { message, code, status } = getErrorDetails(error);
  const normalized = message.toLocaleLowerCase('es-MX');

  if (
    /pausa/.test(normalized)
    && esMensajeClaroEnEspanol(message)
    && !esTecnico(message)
  ) {
    return message;
  }

  if (
    code === '42501'
    || status === 403
    || /permission denied|row.level security|not authorized|unauthorized|forbidden|insufficient privilege/i.test(message)
  ) {
    return 'No tienes permiso para hacer esto. Revisa que entraste con la cuenta correcta o pide ayuda a soporte.';
  }

  if (
    status === 401
    || code === 'PGRST301'
    || code === 'AUTH_SESSION_MISSING'
    || /jwt expired|session (?:has )?expired|refresh[_ ]token.*(?:expired|invalid|not found)|token.*expired|sesi[oó]n.*vencid/i.test(message)
  ) {
    return 'Tu sesión venció. Inicia sesión de nuevo para continuar.';
  }

  if (code === 'PGRST116' || status === 404) {
    return 'No encontramos ese registro. Revisa que abriste el correcto o pide ayuda a soporte.';
  }

  if (
    status === 429
    || /network|failed to fetch|fetch failed|timeout|timed out|connection|offline|sin conexi[oó]n|sin se[nñ]al/i.test(message)
  ) {
    return 'No hay señal. Revisa tu conexión y vuelve a intentarlo.';
  }

  if (status !== undefined && status >= 500) {
    return 'El servicio no respondió. Espera un momento y vuelve a intentarlo.';
  }

  if (/servicio.{0,24}(?:no disponible|no respondi[oó]|unavailable)|service.{0,20}unavailable/i.test(normalized)) {
    return 'El servicio no está disponible por ahora. Espera un momento y vuelve a intentarlo.';
  }

  if (/no drivers?|no hay chofer|sin chofer|chofer(?:es)? .{0,24}(?:disponible|en l[ií]nea)|conductor(?:es)? .{0,24}disponible/i.test(normalized)) {
    return 'No hay choferes en línea por ahora. Espera un poco y vuelve a intentarlo.';
  }

  if (/comercio.{0,30}cerrad|cerrad.{0,30}comercio|store.{0,20}closed/i.test(normalized)) {
    return 'El comercio está cerrado y no puede recibir pedidos nuevos. Elige otro o inténtalo cuando abra.';
  }

  if (/(?:precio|tarifa|costo|coste).{0,50}(?:no (?:ha sido |está |fue )?confirmad|sin confirmar|por confirmar|pendiente de confirmar|falta confirmar|debe confirmar|not confirmed)|(?:oferta|propuesta).{0,40}(?:no confirmada|pendiente de confirmar)/i.test(message)) {
    return 'El precio aún no está confirmado. Espera la propuesta y confírmala antes de seguir.';
  }

  if (/perfil de (?:chofer|repartidor|comercio) no vinculado|no hay un perfil de (?:chofer|repartidor|comercio)/i.test(normalized)) {
    return 'Esta cuenta no tiene el perfil necesario. Revisa que entraste con la cuenta correcta o pide ayuda a soporte.';
  }

  if (message && esMensajeClaroEnEspanol(message) && !esTecnico(message)) {
    if (/\b(?:intenta|revisa|elige|selecciona|espera|confirma|inicia|vuelve|contacta|pide|comun[ií]cate)\b/i.test(message)) {
      return message;
    }
    return `${message.trim()} Revisa tus datos o inténtalo de nuevo.`;
  }

  return fallback;
}
