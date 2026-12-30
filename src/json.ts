export type JsonValue = null | boolean | number | string | JsonValue[] | JsonRecord;

export type JsonRecord = { [key: string]: JsonValue };

export interface Entity extends JsonRecord {
    id: JsonValue;
}
