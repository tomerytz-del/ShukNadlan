// ההודעה המוכנה שבכפתור "לקבל את הדוח בוואטסאפ" (cma-send.ts), והזיהוי שלה בוובהוק. שני הצדדים כאן כדי שלא ייפרדו.
export const cmaRequestText = (place: string, id: string): string => `שלחי לי את דוח ה-CMA: ${place} (דוח ${id.slice(0, 8)})`;

/** שמונה התווים הראשונים של הדוח, או null כשזו הודעה רגילה. */
export const cmaRequestId = (text: string): string | null => /^שלחי לי את דוח ה-CMA: .*\(דוח ([0-9a-f]{8})\)$/.exec(text.trim())?.[1] ?? null;
