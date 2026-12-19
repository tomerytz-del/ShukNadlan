-- הערת המסד על sale_closed_via עוד אמרה שהמספרים לא משתנים.
-- 20280204090000 כבר הוחלה, ולכן התיקון כאן ולא שם.
comment on column public.properties.sale_closed_via is
  'איך נסגרה המכירה, כפי שדווח בסימון "נמכר": office = דרך המשרד, other_agent = דרך יועץ/ת נדל״ן אחר/ת, owner_direct = הבעלים מכר/ה בעצמו/ה, other = אחר. ריק = לא דווח. מכירה שאינה office (ריק נשאר בספירה) אינה נספרת ב"עסקאות" ובעמלה המוערכת (_office_deal_rows).';
