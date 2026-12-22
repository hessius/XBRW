/** What a connection report is made of. The caller gathers it; this file stays pure. */
export type ConnectionReportInput = {
    app: string;
    system: string;
    /** Empty where the platform does not say, which is iOS. */
    phone: string;
    /** The failure the user is looking at. */
    error: string | null;
    events: readonly {at: number; text: string}[];
};

/** A MAC address, Android's identifier, or a UUID, which is iOS's. */
const BLUETOOTH_ID =
    /\b(?:[0-9a-f]{2}(?::[0-9a-f]{2}){5}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\b/gi;
/** An xBloom serial: J15 or J20, then its own digits. */
const SERIAL = /\bJ(?:15|20)[0-9A-Z]{6,}\b/g;

/**
 * Take out what identifies a machine, keeping enough to tell two apart.
 *
 * The report is written to be pasted into a public issue. The last four
 * characters are kept because "it tried one id and found another" is one of
 * the things the report has to be able to show.
 */
function redact(text: string): string {
    return text
        .replace(BLUETOOTH_ID, (id) => `[id …${id.replace(/[:-]/g, "").slice(-4)}]`)
        .replace(SERIAL, "[serial]");
}

/**
 * The connection history as text somebody can paste into a bug report.
 *
 * Link events only. The frame log is left out on purpose: its frames carry the
 * serial, and a connection that never opened has none worth reading.
 */
export function connectionReport({app, system, phone, error, events}: ConnectionReportInput): string {
    return [
        "XBRW++ connection report",
        `App: ${app}`,
        `System: ${system}`,
        ...(phone === "" ? [] : [`Phone: ${phone}`]),
        ...(error === null ? [] : [`Error: ${redact(error)}`]),
        "",
        ...(events.length === 0
            ? ["No connection attempts recorded."]
            : events.map(({at, text}) => `${new Date(at).toISOString().slice(11, 23)}  ${redact(text)}`))
    ].join("\n");
}
