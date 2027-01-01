import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { cmaRequestId } from "./cma-request.ts";
import { cmaRow, cmaRowPlace, sendCmaReport } from "./cma-send.ts";
import { ASSISTANT_PHONE } from "./wa-window.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import type Anthropic from "npm:@anthropic-ai/sdk@0.120.0";
import {
  currentSenderId,
  downloadMedia,
  formatForWhatsapp,
  isPublicNumber,
  markReadAndTyping,
  publicNumberConfigured,
  sendButtons,
  sendContactCard,
  sendCtaUrl,
  sendList,
  sendText,
  sendVoiceNote,
  uploadMedia,
  verifySignature,
  WA_CUSTOMER_NOTE,
  type WaSent,
  withSender,
  senderStamp,
} from "./whatsapp.ts";
import {
  addressNote,
  checkVoiceQuota,
  genderOf,
  speakableText,
  synthesizeVoice,
  type VoiceQuota,
  voiceRepliesOn,
  voiceReplyEnabled,
} from "./voice-reply.ts";
import { MediaStageError } from "../_shared/media-error.ts";
import { israelStartIso } from "../_shared/il-time.ts";
import { continueImportDeal, parseDealButtonId, prepareImportJob, type ImportDealOutcome } from "./property-import.ts";
import { prepareLeadImportJob } from "./lead-import.ts";
import { geocodeAfula, geocodeInCity } from "./geocode.ts";
import { choosePhotoTarget, clipTitle, photoContextText, photoRowNote, type PhotoCandidate } from "./photo-target.ts";
import { handleCsmMessage } from "./csm-chat.ts";
import { runCsmMentorTips, runCsmNotify } from "./csm-notify.ts";
import { processAndReviewCsmCall } from "../_shared/csm-review.ts";
import { offerButtonReply, runPropertyOffers } from "./property-offers.ts";
import { matchFeedbackReply } from "./match-feedback.ts";
import {
  answerBuildingDeveloperUnknown,
  markBuildingDeveloperDelivered,
  parseDeveloperUnknownButton,
  runBuildingDeveloperAsks,
} from "./building-developer.ts";
import { coordOfferButtonReply, parseCoordPayload, respondToCoord, runShowingCoord } from "./showing-coord.ts";
import { showingCancelNotifyReply } from "./showing-actions.ts";
import { loadRecentPushesNote, loadReplyPrefix, rememberReplyTo } from "./reply-context.ts";
import {
  type AgentRow,
  type ConversationState,
  destinationReminder,
  loadProfile,
  type OutboxItem,
  profileGaps,
  listingActionReply,
  runAgentTurn,
  showcaseButtonReply,
  warmPromptCache,
} from "./agent.ts";
import { type PublicConversationState, runPublicTurn, warmPublicPromptCache } from "./public-agent.ts";
import {
  FORWARDED_FLAGGED_DENIED,
  FORWARDED_FLAGGED_HISTORY,
  FORWARDED_MARK,
  forwardedGuard,
  forwardedNotice,
  hasForwardedGuard,
  inboundText,
} from "../_shared/injection-scan.ts";
import { serviceMarketLabels as marketLabelsOf } from "../_shared/service-markets.ts";
import { loadAgency } from "../_shared/agency-lookup.ts";
import { collapseCreatedPropertyEdits } from "./listing-defaults.ts";
import { setPairReserve } from "../_shared/wa-pair-pace.ts";
import { type AdminAlertDb, adminAlertDbFor, notifyPlatformAdminsOnce } from "../_shared/admin-alert.ts";
import { alertPlatformAdmins, FALLBACK_AGENT_PATH, fallbackReply, isModelCallError, llmErrorText, llmFailureKind, PUBLIC_FALLBACK_SITE } from "./llm-fallback.ts";
import {
  isLessKeptType,
  LESS_HOLD_DAYS,
  parseLessButton,
  parseMoreButton,
  RESTORE_COMMAND,
  RESTORE_TITLE,
  topicLabel,
} from "../notification-push/notif-digest.ts";
import { authorizeInternalCaller } from "../_shared/cron-auth.ts";
import {
  bareLoginCodes, isLoginPhraseOnly, LOGIN_CODE_TTL_MS, LOGIN_NEEDS_CODE, LOGIN_NEEDS_PHRASE, LOGIN_WELCOME_HISTORY_NOTE, loginWelcomeText,
} from "./login-welcome.ts";
import {
  appendOpsHistory,
  inboundOpsButton,
  OPS_TAP_REPLY,
  TIER_ALLOWED,
  opsQuestionAuthRefusal,
  recordOpsTap,
  runOpsQuestion,
  whatsappAgentBlock,
  whatsappFullyOptedOut,
  type OpsQuestionDb,
  type OpsTapDb,
} from "./ops-question.ts";
import { absoluteUrl, ctaLabel, parseNavId, withClick, withClickUrl } from "../_shared/agent-deep-link.ts";
import {
  FAIR_USE_BUTTON_TYPES, FAIR_USE_CAPTION_TYPES, FAIR_USE_COUNTED_TYPES, fairUseBlocks, isButtonReply,
  isReactionMessage,
} from "./inbound-kind.ts";
import { peelShownMatches, stampShownMatches } from "./lookup_turn.ts";
import { boardButtonLabelForUrl, boardUrlFromRowId } from "./board-listings.ts";
import { demandButton, demandTokenFromRowId } from "./demand-matches.ts";
import {
  abortedTurnPlan,
  CAS_ATTEMPTS,
  entriesAddedSince,
  historyPersistPlan,
  historyWithAppendedTurn,
  nextRequeue,
  rpcMissing,
  runTurnUntilQuiet,
  shouldFlushPendingImages,
  photoAskLead,
  rememberAskedImages,
  takeQueueMarks,
  markVoiceNote,
  unsolicitedPhotoAsk,
  urlsHandledByTurn,
  urlsNotAskedRecently,
  withCatalogNote,
  type LockAcquire,
  type RenewBeat,
  type TurnLockResult,
  type TurnLockStore,
} from "./turn-lock.ts";
import { planWaText, sendOutboxItem, setWaDropLogger, WA_NO_BUTTON, WaBodyNotSentError } from "../_shared/wa-url-guard.ts";
import {
  CADENCE_BACK_TITLE,
  CADENCE_DONE_ID,
  CADENCE_DONE_TITLE,
  CADENCE_LIST_BUTTON,
  CADENCE_MORE_ID,
  CADENCE_MORE_TITLE,
  CADENCE_OFF_CONFIRM_TITLE,
  CADENCE_PATH,
  CADENCE_SAVED_CTA,
  CADENCE_TYPE_BUTTON,
  CADENCE_TYPES_BODY,
  type CadenceChoice,
  meetingsInfo,
  cadenceFocus,
  cadenceGroup,
  cadenceIdFromMessage,
  cadenceOptionRows,
  cadenceTypeBody,
  offAfterText,
  offWarn,
  parseCadenceTap,
  typeConfirmLine,
  typeListRows,
} from "../_shared/notif-cadence.ts";
import { directPostUrl } from "../_shared/open-demand-brief.ts";
import { runEmailIntake } from "./email-intake.ts";
import { planningSheetIntake } from "./planning-sheet-intake.ts";
import {
  docKind,
  documentToText,
  hasMediaBlock,
  MEDIA_TOOLS,
  MEDIA_TOOLS_DENIED,
  type MediaResult,
  mediaForHistory,
  transcribeMedia,
  wrapDocument,
  wrapRecording,
} from "./media-intake.ts";
import { exclusivityOfferLine, exclusivityStagedLine, stageExternalFile } from "../_shared/external-agreement-run.ts";
import { isExclusivityCaption, looksLikeExclusivityAgreement } from "../_shared/external-agreement-decide.ts";
import { handleWaSignVerify } from "../_shared/agreement-wa-verify.ts";
import { VIDEOS_BUCKET } from "../_shared/property-video.ts";
import { checkVideo, pendingVideoFolder, VIDEO_CRM_WHERE, videoReceivedLine } from "./video-intake.ts";
import { handleLawyerLeadVerify } from "../_shared/lawyer-lead-wa.ts";
import { feedbackToMeeting, firstName, parseMeetingPayload, respondToMeeting } from "../_shared/meeting-client.ts";
import {
  catalogBlock,
  type CatalogLink,
  catalogFailureBlock,
  catalogImagesInTurn,
  fetchCatalogItem,
  findCatalogLinks,
  MAX_LINKS_PER_MESSAGE,
} from "./catalog-link.ts";
import { isMeetingOptOutText } from "./meeting-optout.ts";
import { routeFlagOn } from "./agent-model.ts";
import {
  buildTimingRow, clearTurnClock, kindOfMessage, newTurnTiming, recordTurnTiming, setTurnClock,
  takeTurnClock, textBurstWaitMs,
} from "./turn-timing.ts";
import { stopMeetingFollowups } from "./meeting-optout-run.ts";
import { locationBlock, locationLogLine, parseWaLocation, resolveLocationPoint } from "./location-point.ts";
import { claimPhoneAnswer, claimPhoneMessage, claimPhoneNonce, parseClaimButton } from "./claim-phone.ts";
import {
  parsePhoneSigninButton, phoneSigninAnswerReply, phoneSigninCode, phoneSigninVerifyReply,
  phoneSigninEnableCode, phoneSigninEnableReply,
} from "../_shared/phone-signin.ts";

// ============================================================================
// ‏Webhook של Meta WhatsApp Cloud API.
//
// ‏verify_jwt = false: את הפונקציה קוראת Meta, לא הדפדפן, ואין לה JWT של
// Supabase. האימות היחיד הוא חתימת HMAC ‏(X-Hub-Signature-256) מול ה-App
// Secret — בלעדיה כל מי שיודע את הכתובת יכול להתחזות לסוכן/ת.
//
// זרימה: אימות חתימה -> 200 מיידי ל-Meta -> עיבוד ברקע (זיהוי סוכן/ת,
// תמלול/תמונות, LLM עם כלים, תשובה חזרה בוואטסאפ).
//
// ---------------------------------------------------------------------------
// שני ענפים, שני מספרים (מ-10.11.2026)
// ---------------------------------------------------------------------------
// ‏Meta אומרת בכל הודעה לאיזה מספר היא הגיעה (`value.metadata.phone_number_id`).
//
// * **המספר הציבורי** (`WHATSAPP_PUBLIC_PHONE_NUMBER_ID`): תמיד `public-agent.ts`,
//   גם כשהשולח/ת הוא/היא סוכן/ת - שדה מפורש גובר על "אין שורה ב-agency_members".
//   זה המספר שבאתר (`assets/bot-link.js`) ובכרטיס איש הקשר של גבריאלה.
// * **המספר של הסוכנים** (`WHATSAPP_PHONE_NUMBER_ID`): כמו קודם - סוכן/ת לפי
//   `agency_members`, צוות ההטמעה לפי `csm_staff`, ואחרת הבוט הציבורי. השאר
//   נשאר כאן בכוונה: לקוח/ה שעונה לתזכורת על פגישה, לעדכון מיניסייט או
//   להתראה של "הסוכן החכם" מגיע/ה למספר הזה, והנוסחים שם מפנים לכפתור.
//
// התשובה יוצאת מהמספר שההודעה הגיעה אליו (`withSender` ב-whatsapp.ts, סביב
// כל הודעה ב-`handlePayload`). בלי הסוד של המספר הציבורי הכול מספר אחד,
// והניתוב נשען על היעדר השורה כמו עד היום. ‏docs/whatsapp-public-bot.md.
// ============================================================================

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const verifyToken = Deno.env.get("WHATSAPP_VERIFY_TOKEN") || "";
const appSecret = Deno.env.get("WHATSAPP_APP_SECRET") || "";
const openaiKey = Deno.env.get("OPENAI_API_KEY") || "";

const IMAGES_BUCKET = "property-images";
// מגבלות ה-bucket ב-Supabase Storage — תמונה שחורגת תידחה שם ממילא,
// עדיף להגיד לסוכן/ת מה קרה מאשר להיכשל בשקט
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

const UNKNOWN_SENDER_MSG =
  "סליחה, איני מזהה את מספר הטלפון שלך כמורשה במערכת.";
const INACTIVE_AGENT_MSG =
  "החשבון שלך במערכת אינו פעיל כרגע. אפשר לפנות למנהל/ת המשרד.";

/* הבוט הציבורי כבוי כברירת מחדל, וזו הכוונה: פריסה של הפונקציה לא אמורה
   לפתוח את המספר לכל העולם באותו רגע. ‏WHATSAPP_PUBLIC_BOT=on ב-Secrets הוא
   המתג, וכיבויו מחזיר את המספר להתנהגות הקודמת בדיוק. */
const publicBotEnabled =
  (Deno.env.get("WHATSAPP_PUBLIC_BOT") || "").trim().toLowerCase() === "on";

/* בלם הקצב של הענף הציבורי. כל הודעה נכנסת עולה כסף (קריאת LLM, ולפעמים
   תמלול), והמספר חשוף לכל מי שראה אותו בדף הפייסבוק. התקרות נדיבות לאדם
   שמחפש דירה ברצינות, וצרות למי ששולח בלולאה. */
const PUBLIC_HOURLY_LIMIT = 30;
const PUBLIC_DAILY_LIMIT = 120;
const PUBLIC_LIMIT_MSG =
  "הגעת למכסת ההודעות לעכשיו. אפשר להמשיך לחפש באתר, ולחזור אליי מאוחר יותר.";
const PUBLIC_LIMIT_MSG_OLD =
  "הגעת למכסת ההודעות לעכשיו. אפשר להמשיך לחפש באתר - https://shuknadlan.co.il - ולחזור אליי מאוחר יותר.";
/* שיחה שנשכחה אינה ממשיכה מעצמה: מי שכותב שוב אחרי חצי יום מתחיל נקי, כדי
   שהבוט לא יענה על שאלה של אתמול ולא יגרור הקשר שכבר אינו רלוונטי. */
const PUBLIC_IDLE_RESET_HOURS = 12;

/* הסוכן העוזר בוואטסאפ זמין ב-PROFESSIONAL וב-Elite. ‏Pay&GO מקבל/ת תשובה
   שמסבירה מה זה ולאן ללכת, ולא שתיקה: הודעה שלא נענית נראית כמו תקלה, וזה
   בדיוק הרגע שבו כדאי להסביר מה המסלול נותן. השער עצמו הוא whatsappAgentBlock
   (אותו אחד של השאלה התפעולית): פעיל, חיוב פעיל, mid או premium. */
// ‏tier לבדו אינו מסלול: מנוי שהתשלום עליו נכשל (`past_due`) או בוטל
// (`canceled`) נשאר עם `tier = 'mid'` עד ש-`expire_paid_subscriptions` מורידה
// אותו, וכל שאר היכולות בתשלום כבר בודקות את זה (‏`.claude/skills/new-tier-capability`).
const BILLING_INACTIVE_MSG =
  "המנוי שלך אינו פעיל כרגע, ולכן העוזר בוואטסאפ מושהה. לפרטים ולחידוש המנוי:";
const TIER_REQUIRED_MSG =
  "הסוכן העוזר בוואטסאפ זמין במסלולים PROFESSIONAL ו-Elite. " +
  "במסלול Pay&GO אפשר להוסיף ולעדכן נכסים ישירות באיזור הסוכנים. לפרטים ולשדרוג:";
/* בלי מספר ובכוונה: התקרות הן הגדרה פנימית של "שימוש הוגן" (החלטת תומר, 9.11.2026).
   אחוזים מותרים - הם אינם חושפים את התקרה. ‏75%, 90% ו-100% אחרי התשובה של
   גבריאלה (maybeFairUseNotice, פעם אחת לסף לחודש דרך gabriela_fair_use_notices;
   ‏100% רק למי שחצה/תה את הרכה בתוך שיחה פעילה), והחסימה עצמה במקום התשובה
   (fairUseAnnounce). בלי מספר הסרטונים: הוא מוצג בדף ונבדק שם, ועותק כאן היה
   מתיישן בשקט. */
const FAIR_USE_ELITE_PITCH =
  "ב-Elite השימוש ההוגן רחב בהרבה, ויש גם סרטונים שיווקיים כלולים בחודש, הדמיות וחיפוש עסקאות לפי כתובת.";
const FAIR_USE_MSG =
  "הגעת החודש לתקרת השימוש ההוגן של מסלול PROFESSIONAL בעוזרת בוואטסאפ. " +
  "היא חוזרת בתחילת החודש הבא. " + FAIR_USE_ELITE_PITCH +
  " בינתיים אפשר להמשיך לעבוד באיזור הסוכנים. לשדרוג:";
/** ‏Elite: תקרה יומית נגד שימוש לרעה, בלי הצעת שדרוג ובלי מספר (תומר, 29.12.2026). */
const FAIR_USE_DAILY_MSG =
  "הגעת להיום לתקרת השימוש ההוגן בעוזרת בוואטסאפ. היא חוזרת מחר, " +
  "ובינתיים אפשר להמשיך לעבוד באיזור הסוכנים:";
const FAIR_USE_NOTICES: ReadonlyArray<{ threshold: 75 | 90 | 100; body: string }> = [
  // ‏100%: מי שחצה/תה את הרכה **בתוך** שיחה פעילה ממשיך/ה לעבוד, ובלי ההודעה הזו
  // היה/הייתה נעצר/ת בקשיחה באמצע פעולה בלי אזהרה.
  { threshold: 100,
    body: "הגעת לתקרת השימוש ההוגן של PROFESSIONAL בעוזרת החודש. אפשר לסיים את מה שבאמצע, " +
      "ושיחה חדשה תחכה לתחילת החודש הבא. " + FAIR_USE_ELITE_PITCH + " לשדרוג:" },
  { threshold: 90,
    body: "הגעת ל-90% מהשימוש ההוגן של PROFESSIONAL בעוזרת החודש. עוד קצת והיא תחכה לחודש הבא. " +
      FAIR_USE_ELITE_PITCH + " לשדרוג:" },
  { threshold: 75,
    body: "הגעת ל-75% מהשימוש ההוגן של PROFESSIONAL בעוזרת החודש. " + FAIR_USE_ELITE_PITCH + " לשדרוג:" },
];
const FAIR_USE_DEFAULT = 200;
/** התקרה היומית ב-Elite כשאין ערך במסד (gabriela_fair_use_daily_premium). */
const FAIR_USE_DAILY_PREMIUM_DEFAULT = 150;
/** התקרה הקשיחה כשאין ערך במסד: רבע מעל התקרה הרכה. */
const FAIR_USE_HARD_FACTOR = 1.25;
/** כמה פעמים מנסים לשלוח את הודעת החסימה (fairUseAnnounce). כל ניסיון הוא כבר
 *  שתי שליחות (replyCta נופלת לטקסט רגיל), ולכן שניים ולא יותר. */
const FAIR_USE_ANNOUNCE_ATTEMPTS = 2;
/** אחרי כמה זמן תפיסה שלא הסתיימה בשליחה עוברת להודעה הבאה של הסוכן/ת. קצר
 *  מספיק כדי שהודעה מאוחרת תנסה שוב, וארוך מספיק כדי ששאר הרצף (וגם ה-payload
 *  שמעובד הודעה אחר הודעה) לא ינסה כל אחת מחדש. */
const FAIR_USE_RECLAIM_MS = 2 * 60_000;
/** כמה דקות שקט מסיימות "שיחה". בין התקרה הרכה לקשיחה, מי שעבד/ה עם גבריאלה
 *  בחצי השעה האחרונה נמצא/ת באמצע פעולה (היא שאלה מחיר, ביקשה כתובת, מחכה
 *  לתמונות), והרכה אינה קוטעת אותה. מעל הקשיחה גם שיחה פעילה נעצרת, חוץ
 *  מכפתור (fairUseBlocks ב-inbound-kind.ts). */
const FAIR_USE_SESSION_MIN = 30;

/** כמה הודעות טקסט וקול (וכיתובים על תמונות) נחתמו לסוכן/ת מתחילת התקופה (שעון
 *  ישראל), ושתי התקרות. ב-mid התקופה היא חודש. ב-premium היא **יום**, ויש תקרה
 *  אחת (gabriela_fair_use_daily_premium): הרכה שווה לקשיחה, ולכן אין בה שלב ביניים.
 *  לחיצות על כפתורים ותמונות בלי כיתוב אינן נספרות.
 *  ‏`limit` היא הרכה (gabriela_fair_use_monthly): מעליה נעצרת רק פתיחה של שיחה
 *  חדשה. ‏`hard` היא הקשיחה (gabriela_fair_use_hard_monthly): מעליה נעצרת גם
 *  שיחה פעילה. שתיהן פנימיות. קשיחה חסרה או נמוכה מהרכה = רכה × FAIR_USE_HARD_FACTOR
 *  או הרכה עצמה, כך שהקשיחה לעולם אינה מתחת לרכה. */
async function fairUseUsage(agentId: string, tier: string): Promise<{ used: number; limit: number; hard: number }> {
  const daily = tier === "premium";
  const since = israelStartIso(daily ? "day" : "month");
  const counted = () => supabase.from("whatsapp_messages").select("id", { count: "exact", head: true })
    .eq("agent_id", agentId).eq("direction", "in").gte("created_at", since);
  const [{ data: cfg }, typed, captions] = await Promise.all([
    supabase.from("pricing_config").select("key, value")
      .in("key", ["gabriela_fair_use_monthly", "gabriela_fair_use_hard_monthly", "gabriela_fair_use_daily_premium"]),
    counted().in("msg_type", FAIR_USE_COUNTED_TYPES as string[]),
    // ‏like '_%' = body לא ריק (null אינו עונה ל-like).
    counted().in("msg_type", FAIR_USE_CAPTION_TYPES as string[]).like("body", "_%"),
  ]);
  if (typed.error || captions.error) throw typed.error || captions.error;
  const num = (key: string) => {
    const v = Number((cfg || []).find((r: { key: string }) => r.key === key)?.value);
    return Number.isFinite(v) && v > 0 ? v : null;
  };
  const used = (typed.count ?? 0) + (captions.count ?? 0);
  if (daily) {
    const cap = num("gabriela_fair_use_daily_premium") ?? FAIR_USE_DAILY_PREMIUM_DEFAULT;
    return { used, limit: cap, hard: cap };
  }
  const limit = num("gabriela_fair_use_monthly") ?? FAIR_USE_DEFAULT;
  const hard = Math.max(limit, num("gabriela_fair_use_hard_monthly") ?? Math.round(limit * FAIR_USE_HARD_FACTOR));
  return { used, limit, hard };
}

/** איפה ההודעה הנוכחית ביחס לתקרות: סופרת את ההודעות שכבר נחתמו לסוכן/ת בתקופה
 *  (ההודעה הנוכחית עדיין לא), ולכן >= ולא >. ‏"soft" - מעל הרכה, "hard" - מעל
 *  הקשיחה. כשל בקריאה = "ok" (לא חוסמים). */
async function fairUseLevel(agentId: string, tier: string): Promise<"ok" | "soft" | "hard"> {
  try {
    const { used, limit, hard } = await fairUseUsage(agentId, tier);
    return used >= hard ? "hard" : used >= limit ? "soft" : "ok";
  } catch (err) {
    console.error("fair use check failed", err);
    return "ok";
  }
}

/** האם הסוכן/ת באמצע פעולה עם גבריאלה, ולכן התקרה אינה עוצרת את ההודעה: הודעה
 *  שעברה את השער (נחתמה ל-agent_id) ב-FAIR_USE_SESSION_MIN הדקות האחרונות.
 *  ‏**לא כפתור** (FAIR_USE_BUTTON_TYPES): כפתורים עוברים תמיד, ולחיצה על התראה
 *  ישנה הייתה פותחת חצי שעה בלי תקרה. ‏**ולא pending_images:** תמונות שלא שויכו
 *  אינן נמחקות (20271102093000), ותמונה מלפני שבוע הייתה פוטרת לתמיד. תמונה
 *  שנשלחה עכשיו כבר נחתמה, ולכן היא מכוסה כאן. הודעה שנחסמה אינה נחתמת, ולכן
 *  החסימה עצמה אינה פותחת שיחה. כשל בקריאה = לא חוסמים, כמו fairUseLevel. */
async function fairUseInProgress(agentId: string): Promise<boolean> {
  try {
    const since = new Date(Date.now() - FAIR_USE_SESSION_MIN * 60_000).toISOString();
    const { count, error } = await supabase.from("whatsapp_messages").select("id", { count: "exact", head: true })
      .eq("agent_id", agentId).eq("direction", "in").gte("created_at", since)
      .not("msg_type", "in", `(${FAIR_USE_BUTTON_TYPES.join(",")})`);
    if (error) throw error;
    return (count ?? 0) > 0;
  } catch (err) {
    console.error("fair use session check failed", err);
    return true;
  }
}

/** הודעת החסימה: פעם אחת לשיחה, ובלי שכישלון ישתיק אותה. שורה אחת לסוכן/ת
 *  ב-gabriela_fair_use_blocks, והתפיסה היא כתיבה אטומית אליה:
 *  ‏(1) אין שורה - insert ... on conflict do nothing, ומי שהכניס/ה שולח/ת. רצף
 *      (אלבום, כמה הודעות ברצף) מגיע כ-webhooks במקביל, ורק אחת תופסת.
 *  ‏(2) יש שורה - update מותנה: נשלחה לפני יותר מ-FAIR_USE_SESSION_MIN דקות (שיחה
 *      חדשה, הודעה חדשה), או נתפסה ולא נשלחה לפני יותר מ-FAIR_USE_RECLAIM_MS
 *      (הניסיון הקודם נכשל). Postgres בודק את התנאי מחדש אחרי נעילת השורה, ולכן
 *      שני מעדכנים במקביל אינם תופסים שניהם. חלון נגלל ולא משבצות שעון - אחרת
 *      רצף שחוצה גבול משבצת תופס פעמיים.
 *  ‏(3) התופס/ת מנסה FAIR_USE_ANNOUNCE_ATTEMPTS פעמים. הצלחה כותבת sent_at;
 *      כישלון משאיר את התפיסה, וההודעה הבאה של הסוכן/ת אחרי FAIR_USE_RECLAIM_MS
 *      מנסה שוב. לא מוחקים: מחיקה גרמה לכל תמונה באותו payload לנסות מחדש.
 *  ‏(4) כשל בתפיסה עצמה (הטבלה עוד לא קיימת) - שולחים בלעדיה. עדיפה כפילות
 *      נדירה על שתיקה.
 *  ב-Elite התופס/ת גם מודיע/ה למנהלי הפלטפורמה, פעם אחת ביום לסוכן/ת (לפי הכותרת):
 *  תקרה יומית כזו היא כמעט תמיד תקלה או שימוש לרעה ולא עבודה רגילה. */
async function fairUseAnnounce(
  agent: { id: string; tier?: unknown; display_name?: string | null },
  from: string,
): Promise<void> {
  const agentId = agent.id;
  const elite = agent.tier === "premium";
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  let claimed = false;
  const ins = await supabase.from("gabriela_fair_use_blocks")
    .upsert({ agent_id: agentId, claimed_at: nowIso, sent_at: null },
      { onConflict: "agent_id", ignoreDuplicates: true })
    .select("agent_id");
  if (ins.error) {
    console.error("fair use block claim failed", ins.error.message);
    claimed = true;   // ‏(4)
  } else if (ins.data?.length) {
    claimed = true;
  } else {
    const sentBefore = new Date(now - FAIR_USE_SESSION_MIN * 60_000).toISOString();
    const claimBefore = new Date(now - FAIR_USE_RECLAIM_MS).toISOString();
    const upd = await supabase.from("gabriela_fair_use_blocks")
      .update({ claimed_at: nowIso, sent_at: null })
      .eq("agent_id", agentId)
      .or(`sent_at.lt.${sentBefore},and(sent_at.is.null,claimed_at.lt.${claimBefore})`)
      .select("agent_id");
    if (upd.error) console.error("fair use block reclaim failed", upd.error.message);
    claimed = !upd.error && (upd.data?.length ?? 0) > 0;
  }
  if (!claimed) return;
  if (elite) {
    await notifyPlatformAdminsOnce(adminAlertDb, {
      type: "ops_alert",
      title: `גבריאלה: ${agent.display_name || "סוכן/ת"} ב-Elite הגיע/ה לתקרה היומית`,
      body: "ההודעות הבאות יחכו למחר. כדאי לבדוק אם זו תקלה או שימוש חריג. " +
        "התקרה ב-pricing_config (gabriela_fair_use_daily_premium).",
      sinceIso: israelStartIso("day"),
    });
  }
  for (let attempt = 0; attempt < FAIR_USE_ANNOUNCE_ATTEMPTS; attempt++) {
    if (attempt) await sleep(1_500);
    const sent = elite
      ? await replyCta(from, FAIR_USE_DAILY_MSG, "לאיזור הסוכנים", `${SITE_BASE}/crm`, agentId, WA_NO_BUTTON)
      : await replyCta(from, FAIR_USE_MSG, PRICING_BUTTON, `${SITE_BASE}/pricing`, agentId, WA_NO_BUTTON);
    if (sent) {
      await supabase.from("gabriela_fair_use_blocks").update({ sent_at: new Date().toISOString() })
        .eq("agent_id", agentId);
      return;
    }
  }
}

/** אחרי התשובה של גבריאלה, ל-PROFESSIONAL בלבד: הודעת 75% או 90% עם הצעה
 *  ל-Elite, פעם אחת לסף לחודש. ההודעה הנוכחית כבר נחתמה כאן, ולכן המונה כולל
 *  אותה. הסף הגבוה גובר: מי שקפץ/ה מ-70% ל-92% בתור אחד מקבל/ת רק את 90%.
 *  הכתיבה ל-gabriela_fair_use_notices היא התפיסה (on conflict do nothing),
 *  ולכן שני תורים במקביל אינם שולחים פעמיים. כשל = בלי הודעה, לא בלי תשובה. */
async function maybeFairUseNotice(agent: { id: string; tier?: unknown }, from: string): Promise<void> {
  if (String(agent.tier ?? "") !== "mid") return;
  try {
    const { used, limit, hard } = await fairUseUsage(agent.id, "mid");
    const pct = (used / limit) * 100;
    const notice = FAIR_USE_NOTICES.find((n) => pct >= n.threshold);
    if (!notice) return;
    // ‏100% ("אפשר לסיים את מה שבאמצע") רק למי שחצה/תה את הרכה בתוך שיחה, ורק
    // כשיש באמת מרווח עד הקשיחה. לא למי שכבר קיבל/ה את הודעת החסימה (שורה ב-
    // gabriela_fair_use_blocks) - למשל נחסם/ה ואז לחץ/ה על כפתור, שעובר ומגיע לכאן:
    // שתי הודעות תקרה סותרות.
    if (notice.threshold === 100) {
      if (hard <= limit) return;
      const { count: blocked } = await supabase.from("gabriela_fair_use_blocks")
        .select("agent_id", { count: "exact", head: true })
        .eq("agent_id", agent.id).gte("claimed_at", israelStartIso("month"));
      if ((blocked ?? 0) > 0) return;
    }
    const month = israelStartIso("month").slice(0, 10);
    const { data: claimed, error } = await supabase.from("gabriela_fair_use_notices")
      .upsert({ agent_id: agent.id, month, threshold: notice.threshold },
        { onConflict: "agent_id,month,threshold", ignoreDuplicates: true })
      .select("threshold");
    if (error) throw error;
    if (!claimed?.length) return;   // כבר נשלחה החודש
    await sendOutbox(from, [{
      kind: "cta", body: notice.body, label: PRICING_BUTTON,
      url: `${SITE_BASE}/pricing?utm_source=gabriela&utm_medium=whatsapp&utm_campaign=fair_use_${notice.threshold}`,
    }], agent.id);
  } catch (err) {
    console.error("fair use notice failed", err);
  }
}
const PRICING_BUTTON = "למסלולים";

const supabase = createClient(supabaseUrl, serviceRoleKey);
const SITE_BASE = (Deno.env.get("SITE_BASE_URL") || "https://shuknadlan.co.il").replace(/\/$/, "");

// מרווח בין הודעות לאותו מספר, גם מול התראות שרצות בפונקציה אחרת.
// בלי המיגרציה ה-RPC נכשל והמרווח המקומי ב-wa-pair-pace נשאר.
setPairReserve(async (phone, gapMs) => {
  const { data, error } = await supabase.rpc("whatsapp_pair_reserve", {
    p_phone: phone,
    p_gap_ms: gapMs,
  });
  if (error) return 0;
  const n = Number(data);
  return Number.isFinite(n) ? n : 0;
});

setWaDropLogger(async (row) => {
  const phone = String(row.wa_phone || "").replace(/\D/g, "");
  let agent_id: string | null = null;
  if (phone) {
    const { data } = await supabase.from("agency_members").select("id").eq("phone_e164", phone).maybeSingle();
    agent_id = data?.id ?? null;
  }
  await supabase.from("whatsapp_messages").insert({
    ...senderStamp(),
    direction: "out",
    wa_phone: row.wa_phone,
    agent_id,
    msg_type: "text",
    body: row.body,
    error: row.error,
  });
});

async function outboundAfterInbound(phone: string, waMessageId: string): Promise<boolean> {
  const { data: inbound } = await supabase.from("whatsapp_messages")
    .select("created_at")
    .eq("wa_message_id", waMessageId)
    .eq("direction", "in")
    .maybeSingle();
  if (!inbound?.created_at) return false;
  const { data: out } = await supabase.from("whatsapp_messages")
    .select("id")
    .eq("wa_phone", phone)
    .eq("direction", "out")
    .gte("created_at", inbound.created_at)
    .limit(1);
  return !!out?.length;
}

async function fallbackConversation(
  agentId: string | null,
  phone: string,
): Promise<{ id: string; channel: "agent" | "public" } | null> {
  if (agentId) {
    const { data, error } = await supabase.from("whatsapp_conversations")
      .select("id").eq("agent_id", agentId).maybeSingle();
    if (error || !data?.id) return null;
    return { id: String(data.id), channel: "agent" };
  }
  const { data, error } = await supabase.from("whatsapp_public_conversations")
    .select("id").eq("wa_phone", phone).maybeSingle();
  if (error || !data?.id) return null;
  return { id: String(data.id), channel: "public" };
}

async function replyAfterLlmFailure(
  to: string,
  agentId: string | null,
  err: unknown,
  inboundWaId: string | null,
): Promise<void> {
  const kind = llmFailureKind(err);
  const audience = agentId ? "agent" : "visitor";
  const detail = llmErrorText(err).slice(0, 300);
  console.error("llm turn failed", audience, kind, isModelCallError(err), detail);
  // תשובה שכבר יצאה בתור הזה לא מקבלת הודעת כשל שנייה.
  if (inboundWaId && await outboundAfterInbound(to, inboundWaId)) return;
  const conv = await fallbackConversation(agentId, to);
  let send = true;
  if (conv) {
    const { data, error } = await supabase.rpc("gabriela_llm_fallback_log", {
      p_conversation_id: conv.id,
      p_channel: conv.channel,
      p_reason: kind,
    });
    if (error) {
      const code = String(error.code || "");
      // הטבלה עוד לא עלתה: שולחים, כמו קודם. כשל אחר לא משתיק את התשובה.
      if (code !== "42883" && code !== "PGRST202") console.error("llm fallback log failed", code);
    } else {
      send = data === true;
    }
  }
  if (send) {
    const failText = fallbackReply(kind, audience, SITE_BASE);
    if (audience === "agent") {
      await sendOutbox(to, [{
        kind: "cta",
        body: failText,
        label: "לאזור האישי",
        url: withClickUrl(absoluteUrl(SITE_BASE, FALLBACK_AGENT_PATH), "fallback"),
      }], agentId);
    } else if (kind === "billing") {
      let waMessageId: string | null = null;
      let sendError: string | null = null;
      try {
        waMessageId = await sendCtaUrl(to, failText, "לאתר", PUBLIC_FALLBACK_SITE);
      } catch (err) {
        sendError = String((err as Error)?.message || err);
        console.error("visitor fallback button failed", err);
        try {
          waMessageId = await sendText(to, failText);
        } catch (err2) {
          sendError = String((err2 as Error)?.message || err2);
        }
      }
      await supabase.from("whatsapp_messages").insert({
        ...senderStamp(),
        wa_message_id: waMessageId,
        direction: "out",
        wa_phone: to,
        agent_id: null,
        msg_type: waMessageId && !sendError ? "interactive" : "text",
        body: failText,
        status: waMessageId ? "sent" : null,
        error: sendError,
      });
    } else {
      await reply(to, failText, agentId, { customer: true });
    }
  }
  if (!isModelCallError(err)) return;
  await alertPlatformAdmins(adminAlertDb, kind, detail);
}

/** התראות למנהלי הפלטפורמה (_shared/admin-alert.ts): כשל מודל, והתקרה של התשובות הקוליות. */
const adminAlertDb: AdminAlertDb = adminAlertDbFor(supabase);

// ---------------------------------------------------------------------------
// יומן הודעות
// ---------------------------------------------------------------------------

/**
 * רושמת הודעה נכנסת. מחזירה false אם ה-wa_message_id כבר קיים — כלומר Meta
 * שלחה את אותה הודעה פעם נוספת (מה שהיא עושה כשלא ענינו 200 מספיק מהר),
 * ואסור לעבד אותה שוב ולייצר נכס כפול.
 */
async function logInbound(msg: Record<string, any>): Promise<boolean> {
  const { error } = await supabase.from("whatsapp_messages").insert({
    ...senderStamp(),
    wa_message_id: msg.id,
    direction: "in",
    wa_phone: msg.from,
    msg_type: msg.type || "unknown",
    body: msg.text?.body || msg.image?.caption || contactsLogLine(msg.contacts) || locationLogLine(msg.location) || null,
  });
  if (error) {
    if (error.code === "23505") return false; // כבר טופלה
    console.error("inbound log failed", error);
    return true;
  }
  await rememberReplyTo(supabase, String(msg.id || ""), msg);
  return true;
}

async function replyButtons(
  to: string,
  raw: string,
  buttons: { id: string; title: string }[],
  agentId: string | null,
): Promise<void> {
  const body = formatForWhatsapp(raw);
  let waMessageId: string | null = null;
  let sendError: string | null = null;
  try {
    waMessageId = await sendButtons(to, body, buttons);
  } catch (err) {
    sendError = String((err as Error)?.message || err);
    console.error("reply buttons failed", err);
  }
  await supabase.from("whatsapp_messages").insert({
    ...senderStamp(),
    wa_message_id: waMessageId,
    direction: "out",
    wa_phone: to,
    agent_id: agentId,
    msg_type: "interactive",
    body: `${body}\n[${buttons.map((b) => b.title).join(" | ")}]`,
    status: waMessageId ? "sent" : null,
    error: sendError,
  });
  if (sendError) await reply(to, body, agentId);
}

function importGeocode() {
  return (city: string, street: string, house: string) =>
    city === "עפולה" ? geocodeAfula(street, house, supabase) : geocodeInCity(supabase, city, street, house);
}

/** תשובה על סוג עסקה חסר בייבוא. הטקסט בלי כתובת; הקישור רק בכפתור. */
async function sendImportDeal(
  from: string,
  agentId: string,
  conv: ConversationState,
  outcome: ImportDealOutcome,
): Promise<void> {
  if (outcome.buttons?.length) await replyButtons(from, outcome.text, outcome.buttons, agentId);
  else await reply(from, outcome.text, agentId);
  if (outcome.ctaPath && outcome.ctaLabel && outcome.ctaBody) {
    await replyCta(from, outcome.ctaBody, outcome.ctaLabel, absoluteUrl(SITE_BASE, outcome.ctaPath), agentId);
  }
  rememberListingAction(conv, outcome.text);
  await saveConversation(agentId, from, conv);
}

async function restoreLessNotifs(to: string, agentId: string, type: string | null): Promise<void> {
  const released = await supabase.rpc("notification_push_less_release", {
    p_agent: agentId,
    p_type: type,
  });
  let error = released.error;
  if (error) {
    // הפונקציה עולה עם המיגרציה. עד אז אותה מחיקה, בלי לסמן skipped.
    let q = supabase.from("agent_notif_less").delete().eq("agent_id", agentId);
    if (type) q = q.eq("notif_type", type);
    error = (await q).error;
  } else if (released.data !== true) {
    await reply(to, "לא מצאתי הפחתה להחזיר.", agentId);
    return;
  }
  if (error) {
    console.error("notif less restore failed", error.message);
    await reply(to, "לא הצלחתי להחזיר את ההתראות. אפשר לנסות שוב, או מהמסך התראות והודעות.", agentId);
    return;
  }
  const what = type ? `בנושא ${topicLabel(type)} ` : "";
  await reply(to, `החזרתי את ההתראות ${what}לקצב הרגיל.`, agentId);
}

async function replyCta(
  to: string,
  raw: string,
  label: string,
  url: string,
  agentId: string | null,
  fallbackNote = "",
): Promise<boolean> {
  const body = formatForWhatsapp(raw);
  let waMessageId: string | null = null;
  let sendError: string | null = null;
  try {
    waMessageId = await sendCtaUrl(to, body, label, url);
  } catch (err) {
    sendError = String((err as Error)?.message || err);
    console.error("reply cta failed", err);
    const plain = fallbackNote ? `${body}\n${fallbackNote}` : body;
    try {
      waMessageId = await sendText(to, plain);
      sendError = null;
    } catch (err2) {
      sendError = String((err2 as Error)?.message || err2);
    }
  }
  await supabase.from("whatsapp_messages").insert({
    ...senderStamp(),
    wa_message_id: waMessageId,
    direction: "out",
    wa_phone: to,
    agent_id: agentId,
    msg_type: "interactive",
    body,
    status: waMessageId ? "sent" : null,
    error: sendError,
  });
  return sendError == null;
}

async function reply(
  to: string,
  raw: string,
  agentId: string | null,
  opts?: { keepUrls?: boolean; contactName?: string; customer?: boolean },
): Promise<void> {
  await sendReply(to, raw, agentId, opts);
}

/** ‏`reply`, ומחזירה האם ההודעה יצאה. ‏`reply` נשארת void: היא מועברת כקולבק לטיפוסים כאלה. */
async function sendReply(
  to: string,
  raw: string,
  agentId: string | null,
  opts?: { keepUrls?: boolean; contactName?: string; customer?: boolean },
): Promise<boolean> {
  // היומן רושם את מה שיצא בפועל, לא את מה שהמודל כתב. אחרת בדיקה ביומן
  // הייתה מראה מקף ארוך שהסוכן/ת מעולם לא קיבל/ה.
  // keepUrls: נוסח שהסוכן/ת מעביר/ה ללקוח/ה מהוואטסאפ האישי, והקישור חייב להישאר.
  const formatted = formatForWhatsapp(raw);
  const planned = opts?.keepUrls ? null : planWaText(formatted);
  const emptyNote = opts?.customer ? WA_CUSTOMER_NOTE : WA_NO_BUTTON;
  const body = opts?.keepUrls
    ? formatted
    : (planned!.text || (planned!.stripped ? emptyNote : formatted));
  const sent: WaSent[] = [];
  try {
    // מזהה ההודעה של מטא נשמר כדי שאירועי המסירה שיחזרו יידעו על איזו שורה
    // לשבת. בלעדיו "נשלח" הוא כל מה שנדע לעולם — וזה בדיוק ההבדל בין הודעה
    // שלא הגיעה לבין הודעה שהגיעה ומישהו פספס. היומן שומר כל הודעה שיצאה,
    // כולל כפתור המשך, בלי כתובת בגוף.
    await sendText(to, raw, sent, opts?.contactName, !!opts?.keepUrls, !!opts?.customer);
    const parts = sent.length ? sent : [{ id: null, kind: "text" as const, body }];
    for (const part of parts) {
      await supabase.from("whatsapp_messages").insert({
        ...senderStamp(),
        wa_message_id: part.id,
        direction: "out",
        wa_phone: to,
        agent_id: agentId,
        msg_type: part.kind,
        body: part.body || body,
        status: part.id ? "sent" : null,
      });
    }
    return true;
  } catch (err) {
    console.error("reply failed", err);
    if (err instanceof WaBodyNotSentError) {
      const delivered: { id: string | null; kind: string; body: string }[] = sent.length
        ? sent
        : err.delivered.map((part) => ({ id: part.id, kind: part.type, body }));
      for (const part of delivered) {
        const kind = part.kind === "video" || part.kind === "image" || part.kind === "text"
          ? part.kind
          : "interactive";
        await supabase.from("whatsapp_messages").insert({
          ...senderStamp(),
          wa_message_id: part.id,
          direction: "out",
          wa_phone: to,
          agent_id: agentId,
          msg_type: kind,
          body: part.body || body,
          status: part.id ? "sent" : null,
        });
      }
    }
    await supabase.from("whatsapp_messages").insert({
      ...senderStamp(),
      direction: "out",
      wa_phone: to,
      agent_id: agentId,
      msg_type: "text",
      body,
      error: String((err as Error)?.message || err),
    });
  }
  return false;
}

/**
 * תשובה קולית להודעה קולית של הסוכן/ת (voice-reply.ts, ‏docs/voice-reply-spec.md).
 * מחזירה true רק אם ההודעה הקולית יצאה; false = הקורא/ת שולח/ת את הטקסט כמו תמיד.
 * לא מקריאים: קישור, טלפון, לוכסן מגדרי בלי מין, מעל התקרה היומית או האורך.
 * הנמען הוא תמיד `to` של ההודעה הנכנסת. ניסיון שהגיע ל-ElevenLabs נרשם כ-`voice`
 * (גם בכישלון), כי ממנו נספרות התקרות.
 */
async function replyVoice(
  to: string,
  raw: string,
  agentId: string,
  quotaP: Promise<VoiceQuota>,
): Promise<boolean> {
  const written = formatForWhatsapp(raw);
  const spoken = speakableText(written);
  if (!spoken.ok) {
    console.log("voice reply skipped", agentId, spoken.reason);
    return false;
  }
  const quota = await quotaP;
  if (!quota.ok) {
    console.log("voice reply skipped", agentId, quota.reason);
    if (quota.reason === "global_cap") {
      // פעם אחת ביום (כפילות לפי כותרת מאז חצות בישראל).
      await notifyPlatformAdminsOnce(adminAlertDb, {
        type: "ops_alert",
        title: "גבריאלה: התקרה היומית של הודעות קוליות",
        body: "הגענו לתקרה היומית של תשובות קוליות בכל הפלטפורמה. עד חצות כל התשובות יוצאות כטקסט. " +
          "התקרה ב-pricing_config (gabriela_voice_daily_global_cap).",
        sinceIso: israelStartIso("day"),
      });
    }
    return false;
  }
  const row = {
    ...senderStamp(),
    direction: "out",
    wa_phone: to,
    agent_id: agentId,
    msg_type: "voice",
    // התשובה המלאה (עם העיצוב), לא הנוסח המנוקה שהוקרא: זה מה שנשלח בכתב
    // כש-Meta דוחה את ההודעה הקולית אחרי ה-200 (handleStatus)
    body: written,
  };
  const startedAt = Date.now();
  let id: string | null;
  let bytes = 0;
  try {
    const audio = await synthesizeVoice(spoken.text);
    bytes = audio.length;
    id = await sendVoiceNote(to, await uploadMedia(audio, "audio/ogg", "reply.ogg"));
  } catch (err) {
    // כל שלב זורק MediaStageError; משהו אחר הוא כשל רשת בהעלאה או בשליחה.
    const e = err instanceof MediaStageError ? err : null;
    console.error("voice reply failed", agentId, e?.stage ?? "network", e?.status ?? null,
      String((err as Error)?.message || err).slice(0, 300));
    await supabase.from("whatsapp_messages").insert({
      ...row,
      error: `voice_failed:${e?.stage ?? "network"}:${e?.status ?? "-"}`,
    });
    return false;
  }
  // אחרי השליחה: כשל ביומן אינו הופך את התשובה לטקסט כפול.
  console.log("voice reply sent", agentId, `chars=${spoken.text.length}`, `bytes=${bytes}`, `ms=${Date.now() - startedAt}`);
  const { error } = await supabase.from("whatsapp_messages").insert({
    ...row,
    wa_message_id: id,
    status: id ? "sent" : null,
  });
  if (error) console.error("voice reply log failed", error.message);
  return true;
}

/**
 * הודעות כפתורים שכלי הכין בתור (‏`OutboxItem`, למשל create_showcase), אחרי
 * התשובה - כדי שהכפתור יהיה הדבר האחרון במסך. כל אחת נרשמת ביומן כמו `reply`.
 * כישלון אחת אינו עוצר את הבאה; ושורת היומן נושאת את השגיאה.
 */
async function sendOutbox(to: string, items: OutboxItem[], agentId: string | null): Promise<void> {
  // כמה נכסים שנוצרו בתור אחד - הודעת עריכה אחת, לא כפתור לכל נכס.
  // אותו כפתור פעמיים בתור אחד (יצירת נכס ואז עדכון שלו) - פעם אחת.
  const seen = new Set<string>();
  for (const item of collapseCreatedPropertyEdits(items)) {
    const key = item.kind === "cta"
      ? item.url
      : item.kind === "list"
      ? item.rows.map((row) => row.id).join("|")
      : item.buttons.map((b) => b.id).join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    await sendOutboxItem(item, {
      sendCtaUrl: (body, label, url, parts) => sendCtaUrl(to, body, label, url, parts),
      sendList: (body, button, section, rows, parts) => sendList(to, body, button, section, rows, parts),
      sendButtons: async (body, buttons, parts) => {
        const start = parts.length;
        const id = await sendButtons(to, body, buttons, parts);
        const promptId = buttons
          .map((b) => parseDeveloperUnknownButton(b.id))
          .find((value): value is string => !!value);
        const delivered = parts.slice(start).some((part) => part.kind === "interactive" && part.id);
        if (promptId && delivered) await markBuildingDeveloperDelivered(supabase, promptId);
        return id;
      },
      reply: (text) => reply(to, text, agentId),
      log: async (row) => {
        await supabase.from("whatsapp_messages").insert({
          ...senderStamp(),
          direction: "out",
          wa_phone: to,
          agent_id: agentId,
          wa_message_id: row.wa_message_id,
          msg_type: row.msg_type,
          body: row.body,
          status: row.status,
          error: row.error,
        });
      },
      crmUrl: (rowId) => {
        const path = parseNavId(rowId);
        return path ? absoluteUrl(SITE_BASE, path) : null;
      },
    });
  }
}

// ---------------------------------------------------------------------------
// מדיה
// ---------------------------------------------------------------------------

/** מורידה תמונה מוואטסאפ, מעלה ל-Storage ומחזירה URL ציבורי (או null). */
async function storeImage(mediaId: string, agentId: string): Promise<string | null> {
  const { bytes, mimeType } = await downloadMedia(mediaId);
  return storeImageBytes(bytes, mimeType, agentId);
}

/** אותה שמירה, לבתים שכבר בידינו (תמונה מקטלוג וואטסאפ). */
async function storeImageBytes(
  bytes: Uint8Array | ArrayBuffer,
  mimeType: string,
  agentId: string,
): Promise<string | null> {
  if (!ALLOWED_IMAGE_TYPES.includes(mimeType)) {
    console.warn("unsupported image type", mimeType);
    return null;
  }
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    console.warn("image too large", bytes.byteLength);
    return null;
  }

  const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  // אותו bucket ואותה חלוקה לפי סוכן/ת כמו בדשבורד; תיקיית whatsapp מבדילה
  // בין תמונות שהגיעו בצ'אט (עוד בלי property_id) לתמונות שהועלו מהטופס
  const path = `${agentId}/whatsapp/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage.from(IMAGES_BUCKET).upload(path, bytes, {
    contentType: mimeType,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) {
    console.error("image upload failed", error);
    return null;
  }

  return supabase.storage.from(IMAGES_BUCKET).getPublicUrl(path).data.publicUrl;
}

/**
 * סרטון שהסוכן/ת שלח/ה: מוריד, בודק (סוג, משקל, אורך) ושומר כ"ממתין" בתיקיית
 * הוואטסאפ של הסוכן/ת. סרטון ממתין קודם נמחק - יש תמיד אחד, האחרון.
 */
async function storeInboundVideo(
  mediaId: string,
  mimeHint: string,
  agentId: string,
): Promise<{ ok: true; seconds: number | null } | { ok: false; error: string; reply: string }> {
  const retry = "לא הצלחתי לשמור את הסרטון. אפשר לנסות לשלוח אותו שוב? ואפשר גם להעלות מה-CRM: " + VIDEO_CRM_WHERE;
  const bucket = supabase.storage.from(VIDEOS_BUCKET);
  const folder = pendingVideoFolder(agentId);
  // ממתין קודם יורד גם כשהחדש נדחה: אחרת "צרפי את הסרטון" אחרי דחייה היה
  // מצרף סרטון של נכס אחר מהבוקר.
  const dropOld = async () => {
    const { data } = await bucket.list(folder, { limit: 20 });
    const paths = (data || []).filter((f) => f.id).map((f) => `${folder}/${f.name}`);
    if (paths.length) await bucket.remove(paths).catch(() => {});
  };
  const reject = async (check: { code: string; reply: string }) => {
    await dropOld();
    return { ok: false as const, error: `video_${check.code}`, reply: check.reply };
  };
  // סוג שלא יתנגן נדחה לפי מה ש-Meta הצהירה, לפני שמורידים את הקובץ.
  if (mimeHint) {
    const early = checkVideo(new Uint8Array(0), mimeHint);
    if (!early.ok) return reject(early);
  }
  let file: { bytes: Uint8Array; mimeType: string };
  try {
    [file] = await Promise.all([downloadMedia(mediaId), dropOld()]);
  } catch (err) {
    console.error("video download failed", err);
    return { ok: false, error: "media_download_failed", reply: retry };
  }
  const check = checkVideo(file.bytes, file.mimeType);
  if (!check.ok) return reject(check);

  const { error } = await bucket.upload(`${folder}/${crypto.randomUUID()}.${check.ext}`, file.bytes, {
    contentType: check.mime,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) {
    console.error("video upload failed", error);
    return { ok: false, error: "video_upload_failed", reply: retry };
  }
  return { ok: true, seconds: check.seconds };
}

/** מתמללת הודעה קולית דרך Whisper. מחזירה null אם אין מפתח/נכשל.
 *  הצינור המשותף (‏_shared/whisper.ts) מנסה שוב בשם אחר כשהקובץ נדחה
 *  כ-"Invalid file format" - הקלטות מאנדרואיד (מעטפת 3gp, ‏aac) נדחו כאן
 *  כשהסיומת נגזרה מהסוג בלבד (11.10.2026, ‏AUD-....). */
async function transcribeAudio(mediaId: string): Promise<string | null> {
  try {
    const { bytes, mimeType } = await downloadMedia(mediaId);
    const r = await transcribeMedia({
      supabase, openaiKey, agentId: "", bytes, mime: mimeType, call: false,
    });
    return r.ok ? r.text : null;
  } catch (err) {
    console.error("transcription failed", err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// כרטיסי איש קשר והודעות מועברות
//
// מה שהטלפון לא מוסר לאתר, וואטסאפ כן מוסר: סוכן/ת פותח/ת את השיחות
// האחרונות, "שתף איש קשר" ← העוזר, והכרטיס מגיע כאן כהודעה מסוג `contacts`.
// זו הדרך היחידה שעובדת גם באייפון — דפדפן אינו רואה את יומן השיחות ואת
// אנשי הקשר בשום מכשיר (‏docs/crm-contacts-import.md).
//
// הבדיקה אם המספר כבר בקובץ נעשית כאן בקוד ולא מבוקשת מהמודל: היא זולה,
// דטרמיניסטית, ו"הוא כבר לקוח שלך" היא בדיוק השורה שחוסכת כרטיס כפול.
// ---------------------------------------------------------------------------

/** כמה כרטיסים לכל היותר מעובדים מהודעה אחת. שיתוף של מאה אנשי קשר הוא
 *  כמעט תמיד טעות, והוא היה ממלא את ההקשר של המודל. */
const MAX_SHARED_CONTACTS = 20;

type SharedContact = { name: string; phones: string[]; emails: string[]; company: string };

function parseSharedContacts(raw: unknown): SharedContact[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_SHARED_CONTACTS).map((c: Record<string, any>) => {
    const n = c?.name || {};
    const name = String(
      n.formatted_name || [n.first_name, n.middle_name, n.last_name].filter(Boolean).join(" ") || "",
    ).trim();
    const phones = (Array.isArray(c?.phones) ? c.phones : [])
      .map((p: Record<string, any>) => localPhone(String(p?.wa_id || p?.phone || "")))
      .filter(Boolean);
    const emails = (Array.isArray(c?.emails) ? c.emails : [])
      .map((e: Record<string, any>) => String(e?.email || "").trim())
      .filter(Boolean);
    return {
      name,
      phones: [...new Set(phones)] as string[],
      emails: [...new Set(emails)] as string[],
      company: String(c?.org?.company || "").trim(),
    };
  }).filter((c) => c.name || c.phones.length);
}

/** ‏972521234567 / +972-52-123-4567 → 0521234567. מספר זר נשאר כמו שהוא. */
function localPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("972") && digits.length >= 11) return "0" + digits.slice(3);
  return raw.trim().startsWith("+") ? "+" + digits : digits;
}

function phoneKey(raw: unknown): string {
  return String(raw ?? "").replace(/\D/g, "").slice(-9);
}

function contactsLogLine(raw: unknown): string | null {
  const list = parseSharedContacts(raw);
  return list.length ? `[איש קשר] ${list.map((c) => c.name || c.phones[0]).join(", ")}` : null;
}

/**
 * הופכת כרטיסי איש קשר לטקסט שהמודל מבין, ומסמנת מי כבר בקובץ הלקוחות.
 * ההשוואה לפי תשע הספרות האחרונות, בדיוק כמו בדיקת הכפילות ב-`create_client`.
 */
async function contactsToText(raw: unknown, agentId: string): Promise<string> {
  const list = parseSharedContacts(raw);
  if (!list.length) return "";

  const { data: clients } = await supabase
    .from("agent_clients")
    .select("full_name, phone, status")
    .eq("agent_id", agentId)
    .not("phone", "is", null)
    .limit(2000);
  const byPhone = new Map<string, { full_name: string; status: string }>();
  for (const c of clients || []) {
    const k = phoneKey(c.phone);
    if (k.length === 9) byPhone.set(k, c);
  }

  const lines = list.map((c, i) => {
    const parts = [c.name || "(ללא שם)", ...c.phones, ...c.emails];
    if (c.company) parts.push(`חברה: ${c.company}`);
    const hit = c.phones.map((p) => byPhone.get(phoneKey(p))).find(Boolean);
    const mark = hit
      ? ` - כבר בקובץ הלקוחות בשם "${hit.full_name}" (סטטוס ${hit.status})`
      : " - לא בקובץ הלקוחות";
    return `${i + 1}. ${parts.join(" | ")}${mark}`;
  });
  return `[איש קשר ששותף]\n${lines.join("\n")}`;
}

/** ‏Meta מסמנת הודעה מועברת ב-`context.forwarded`. בלי הסימון הזה המודל היה
 *  קורא "תוריד לי את המחיר" של לקוח/ה כהוראה של הסוכן/ת. */
/**
 * בדיקת ההזרקה על טקסט שנכנס לעוזרת של הסוכנים (‏injection-scan.ts). נסרק
 * **הטקסט הגולמי** של ההודעה, לפני שהקוד מוסיף לו בלוקים משלו. מחזיר שורה
 * שנצמדת להודעה. מחזיר את ההודעה כפי שהיא נכנסת לתור: סימון מועברת, הטקסט, והשורה.
 *
 * מועברת: כל הסוגים, והתור רץ בקריאה בלבד (‏hasForwardedGuard ב-playTextTurn).
 * מוקלדת: הסוכן/ת נותן/ת את ההוראות, ולכן רק זהירות - בלי צמצום כלים.
 */
function inbound(body: string, msg: Record<string, any>, agentId: string): string {
  const forwarded = !!forwardedPrefix(msg);
  const { text, findings } = inboundText(body, forwarded);
  if (findings.length) {
    console.warn("agent inbound injection flagged", agentId, forwarded ? "forwarded" : "typed", JSON.stringify(findings));
  }
  return text;
}

/** טקסט שכתבו אחרים ונכנס לבלוק שהקוד בונה (שם המקום והכתובת במיקום - מהמפה או
 *  מעסק, לא מהסוכן/ת): **תמיד** הסריקה המלאה של מועברת, גם כשההודעה עצמה אינה
 *  מועברת, וממצא מצמיד את `forwardedGuard` - התור רץ בקריאה בלבד (‏hasForwardedGuard).
 *  מחזירה רק את שורת האזהרה, או "" כשאין ממצא. */
function thirdPartyGuardLine(raw: string, agentId: string): string {
  if (!raw.trim()) return "";
  const { findings } = inboundText(raw, true);
  if (!findings.length) return "";
  console.warn("agent inbound injection flagged", agentId, "third_party", JSON.stringify(findings));
  return "\n" + forwardedGuard(findings);
}

function forwardedPrefix(msg: Record<string, any>): string {
  return msg.context?.forwarded || msg.context?.frequently_forwarded ? FORWARDED_MARK + "\n" : "";
}

// ---------------------------------------------------------------------------
// קישור לפריט בקטלוג וואטסאפ (‏catalog-link.ts)
//
// הקישור נקרא כאן, לפני הרצף, ולא בכלי של המודל: זה דטרמיניסטי, וכך המודל
// רואה את הפריט באותו תור שבו הסוכן/ת שלח/ה אותו. התמונה **אינה** נכנסת
// לרשימת התמונות הממתינות כאן - רק אחרי שהרצף נאסף (‏`attachCatalogImage`),
// כי שני פריטים ברצף אחד היו מחברים את שתי התמונות לנכס הראשון.
// ---------------------------------------------------------------------------

const CATALOG_IMAGE_TIMEOUT_MS = 10000;

/** מורידה את תמונת הפריט מה-CDN של Meta ושומרת אותה כמו תמונה מהצ'אט.
 *  הכתובת שם חתומה ופגה תוך ימים, ולכן שומרים עותק ולא קישור. */
async function storeCatalogImage(url: string, agentId: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(CATALOG_IMAGE_TIMEOUT_MS) });
    if (!res.ok) {
      console.warn("catalog image fetch failed", res.status);
      return null;
    }
    const mimeType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const bytes = new Uint8Array(await res.arrayBuffer());
    return await storeImageBytes(bytes, mimeType, agentId);
  } catch (err) {
    console.error("catalog image failed", err);
    return null;
  }
}

const CATALOG_FALLBACK_WAIT_MS = 12000;
const CATALOG_FALLBACK_POLL_MS = 700;

/**
 * הדף דרך המסד (pg_net), כשהבקשה הישירה מהפונקציה נכשלה. wa.me ענה 400
 * לבקשה מכאן ו-200 לאותו קישור מהמסד (מיגרציה 20270217090000). ‏pg_net
 * אסינכרוני: הבקשה יוצאת כשה-RPC הראשון נסגר, והתשובה נשאלת עד שהיא מגיעה.
 */
async function catalogPageViaDb(link: CatalogLink): Promise<string | null> {
  const { data: id, error } = await supabase.rpc("whatsapp_catalog_fetch_start", {
    p_product: link.productId, p_phone: link.phone,
  });
  if (error || id == null) {
    console.error("catalog db fetch start failed", error);
    return null;
  }
  const deadline = Date.now() + CATALOG_FALLBACK_WAIT_MS;
  while (Date.now() < deadline) {
    await sleep(CATALOG_FALLBACK_POLL_MS);
    const { data: rows, error: readErr } = await supabase.rpc("whatsapp_catalog_fetch_result", { p_id: id });
    if (readErr) {
      console.error("catalog db fetch result failed", readErr);
      return null;
    }
    const row = (rows as { status_code: number | null; content: string | null; error_msg: string | null }[] | null)?.[0];
    if (!row) continue;
    if (row.status_code !== 200 || !row.content) {
      console.warn("catalog db fetch failed", row.status_code, row.error_msg);
      return null;
    }
    return row.content;
  }
  console.warn("catalog db fetch timed out", link.url);
  return null;
}

/** הטקסט שמתווסף להודעה עם קישור לקטלוג: בלוק הפריט, או "לא הצלחתי לקרוא". */
async function catalogLinksToText(body: string, agentId: string, from: string): Promise<string> {
  const links = findCatalogLinks(body);
  if (!links.length) return "";

  const blocks: string[] = [];
  for (const link of links.slice(0, MAX_LINKS_PER_MESSAGE)) {
    const got = await fetchCatalogItem(link, fetch, catalogPageViaDb);
    if ("error" in got) {
      blocks.push(catalogFailureBlock(link, got.error));
      continue;
    }
    const stored = got.item.imageUrl ? await storeCatalogImage(got.item.imageUrl, agentId) : null;
    blocks.push(catalogBlock(link, got.item, stored, from));
  }
  if (links.length > MAX_LINKS_PER_MESSAGE) {
    blocks.push(
      `[בהודעה ${links.length} קישורים לקטלוג, ונקרא רק הראשון. ` +
        "בקשי לשלוח כל פריט בהודעה נפרדת, אחרי שהנוכחי טופל.]",
    );
  }
  return "\n\n" + blocks.join("\n\n");
}

/**
 * אחרי שהרצף נאסף: פריט קטלוג אחד = התמונה שלו מצטרפת לתמונות הממתינות,
 * ו-`create_property` יחבר אותה לנכס כמו תמונה שנשלחה בצ'אט. כמה פריטים =
 * אף תמונה לא מצטרפת (אין דרך לדעת איזו שייכת לאיזה נכס), והמודל מתבקש
 * לטפל בהם אחד אחד. מחזירה את הכתובת שצורפה, או null.
 */
async function attachCatalogImage(
  agentId: string,
  from: string,
  conv: ConversationState,
  userText: string,
): Promise<{ image: string | null; note: string }> {
  const prefix = supabase.storage.from(IMAGES_BUCKET).getPublicUrl(`${agentId}/whatsapp/`).data.publicUrl;
  const { items, images } = catalogImagesInTurn(userText, prefix);
  if (!items) return { image: null, note: "" };
  if (items > 1) {
    return {
      image: null,
      note: `\n\n[בתור הזה ${items} פריטי קטלוג. התמונות שלהם לא צורפו לאף נכס. ` +
        "אל תפתחי מהם נכס: בקשי לשלוח את הקישורים שוב, אחד בכל פעם.]",
    };
  }
  if (images.length !== 1) return { image: null, note: "" };

  const { error } = await supabase.rpc("whatsapp_pending_image_add", {
    p_agent_id: agentId, p_phone: from, p_url: images[0],
  });
  if (error) {
    console.error("catalog image pending add failed", error);
    return { image: null, note: "\n\n[התמונה מהקטלוג לא נשמרה לצירוף. אמרי לסוכן/ת לשלוח אותה בנפרד.]" };
  }
  conv.pending_images = await freshPendingImages(agentId);
  return { image: images[0], note: "" };
}

// ---------------------------------------------------------------------------
// מצב שיחה
// ---------------------------------------------------------------------------
function historyVersionMissing(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const blob = `${error.code || ""} ${error.message || ""}`;
  return error.code === "42703" || error.code === "PGRST204" || /history_version/.test(blob);
}

async function loadConversation(
  agentId: string,
  phone: string,
): Promise<ConversationState> {
  const base = "history, pending_images, last_property_id, last_client_id";
  // גרסה והיסטוריה באותה שורה. שתי שאילתות אפשרו append באמצע, ואז
  // compare-and-set על גרסה ישנה דרס את מה שנוסף.
  let { data, error } = await supabase
    .from("whatsapp_conversations")
    .select(`${base}, history_version`)
    .eq("agent_id", agentId)
    .maybeSingle();
  let historyVersion: number | null = 0;
  if (error && historyVersionMissing(error)) {
    const second = await supabase
      .from("whatsapp_conversations")
      .select(base)
      .eq("agent_id", agentId)
      .maybeSingle();
    data = second.data as typeof data;
    error = second.error;
    historyVersion = null;
  } else if (error) {
    console.error("conversation load failed", error);
    historyVersion = null;
    data = null;
  } else if (!data) {
    historyVersion = 0;
  } else {
    const n = Number((data as { history_version?: number | null }).history_version);
    historyVersion = Number.isFinite(n) ? n : 0;
  }

  const row = data as {
    history?: Anthropic.MessageParam[];
    pending_images?: string[];
    last_property_id?: string | null;
    last_client_id?: string | null;
  } | null;
  const peeled = peelShownMatches((row?.history as Anthropic.MessageParam[]) || []);
  return {
    history: peeled.history,
    shownMatches: peeled.shown,
    pending_images: row?.pending_images || [],
    last_property_id: row?.last_property_id || null,
    last_client_id: row?.last_client_id || null,
    historyVersion,
    loadedHistory: peeled.history.slice(),
    loadedLastClientId: row?.last_client_id || null,
  };
}

async function legacySaveConversation(
  agentId: string,
  phone: string,
  conv: ConversationState,
  history: Anthropic.MessageParam[],
): Promise<void> {
  // ‏**בלי `pending_images`.** הרשימה משתנה רק דרך הפונקציות האטומיות
  // (‏`whatsapp_pending_image_add` / `_take`, מיגרציה 20270115095000). כתיבה
  // שלה מכאן היא מה שאיבד תמונות: אלבום מגיע כבקשות מקבילות, וכל אחת כתבה
  // את הרשימה שקראה - בלי התמונות שהמקבילות הוסיפו בינתיים.
  const { error } = await supabase.from("whatsapp_conversations").upsert({
    agent_id: agentId,
    wa_phone: phone,
    history,
    last_property_id: conv.last_property_id,
    last_client_id: conv.last_client_id,
    last_message_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }, { onConflict: "agent_id" });
  if (error) console.error("conversation save failed", error);
}

async function saveConversation(
  agentId: string,
  phone: string,
  conv: ConversationState,
): Promise<void> {
  const loaded = conv.loadedHistory ?? conv.history;
  const added = entriesAddedSince(loaded, conv.history);
  const fast = stampShownMatches(conv.history, conv.shownMatches);
  if (conv.historyVersion == null) {
    const appended = await appendTurnEntries(agentId, added);
    const plan = historyPersistPlan({
      versionKnown: false,
      append: appended,
      casConflicts: 0,
      casMissing: false,
    });
    if (appended === "ok") conv.loadedHistory = conv.history.slice();
    // upsert מלא רק כשהעמודה וה-RPC עוד לא קיימים. כשל אחר לא דורס.
    if (plan === "legacy") {
      await legacySaveConversation(agentId, phone, conv, fast);
      conv.loadedHistory = conv.history.slice();
    }
    return;
  }

  let expected = conv.historyVersion;
  let body = fast;
  let conflicts = 0;
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const { data, error } = await supabase.rpc("whatsapp_history_cas", {
      p_agent_id: agentId,
      p_phone: phone,
      p_expected: expected,
      p_history: body,
      p_last_property_id: conv.last_property_id,
      p_last_client_id: conv.last_client_id,
    });
    if (error) {
      if (rpcMissing(error) && historyPersistPlan({
        versionKnown: true,
        append: "pending",
        casConflicts: conflicts,
        casMissing: true,
      }) === "legacy") {
        await legacySaveConversation(agentId, phone, conv, fast);
        conv.historyVersion = null;
        conv.loadedHistory = conv.history.slice();
        return;
      }
      console.error("conversation save failed", error);
      return;
    }
    const version = Number(data);
    if (version > 0) {
      const peeled = peelShownMatches(body);
      conv.history = peeled.history;
      conv.shownMatches = peeled.shown;
      conv.loadedHistory = peeled.history.slice();
      conv.loadedLastClientId = conv.last_client_id;
      conv.historyVersion = version;
      return;
    }
    conflicts++;
    const fresh = await loadConversation(agentId, phone);
    expected = fresh.historyVersion ?? 0;
    conv.historyVersion = expected;
    // שיחה (צלצול) שסימנה לקוח/ה בזמן התור לא נדרסת, אם התור עצמו לא בחר אחר.
    if ((conv.loadedLastClientId ?? null) === (conv.last_client_id ?? null)) {
      conv.last_client_id = fresh.last_client_id;
    }
    conv.loadedLastClientId = fresh.last_client_id;
    body = historyWithAppendedTurn(fresh.history, added, {
      ...(fresh.shownMatches || {}),
      ...(conv.shownMatches || {}),
    });
  }
  if (historyPersistPlan({
    versionKnown: true,
    append: "pending",
    casConflicts: conflicts,
    casMissing: false,
  }) === "append") {
    const appended = await appendTurnEntries(agentId, added);
    if (appended !== "ok") console.error("conversation save conflict, append failed");
  }
}

async function appendTurnEntries(
  agentId: string,
  added: Anthropic.MessageParam[],
): Promise<"ok" | "missing" | "failed"> {
  if (!added.length) return "failed";
  const { error } = await supabase.rpc("whatsapp_history_append", {
    p_agent_id: agentId,
    p_entries: added,
  });
  if (!error) return "ok";
  if (rpcMissing(error)) return "missing";
  console.error("history append failed", error);
  return "failed";
}

function turnStore(): TurnLockStore {
  return {
    async acquire(agentId, token): Promise<LockAcquire> {
      const { data, error } = await supabase.rpc("whatsapp_turn_acquire", {
        p_agent_id: agentId,
        p_token: token,
      });
      if (error) {
        if (!rpcMissing(error)) console.error("turn acquire failed", error);
        // בלי ה-RPC אי אפשר לנעול. התור רץ פעם אחת, כמו לפני הנעילה.
        return "unavailable";
      }
      return data === true;
    },
    async renew(agentId, token): Promise<RenewBeat> {
      const { data, error } = await supabase.rpc("whatsapp_turn_renew", {
        p_agent_id: agentId,
        p_token: token,
      });
      if (error) {
        // הפונקציה עלתה לפני המיגרציה: אין דופק, והחכירה במסד עדיין 120 שניות.
        // false כאן היה עוצר תור חי אחרי 15 שניות.
        if (rpcMissing(error)) return "unavailable";
        console.error("turn renew failed", error);
        return "error";
      }
      return data === true;
    },
    async release(agentId, token): Promise<boolean> {
      const { data, error } = await supabase.rpc("whatsapp_turn_release", {
        p_agent_id: agentId,
        p_token: token,
      });
      if (error) {
        console.error("turn release failed", error);
        throw new Error(String(error.message || "turn release failed"));
      }
      return data === true;
    },
  };
}

// ---------------------------------------------------------------------------
// הענף הציבורי
// ---------------------------------------------------------------------------

/**
 * האם המספר חרג מהמכסה. שאילתה אחת ליממה האחרונה, והספירה לשעה נגזרת ממנה
 * בזיכרון — הרצה פעמיים למסד על כל הודעה נכנסת היא מחיר מיותר.
 */
async function publicRateExceeded(phone: string): Promise<boolean> {
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  const { data, error } = await supabase
    .from("whatsapp_messages")
    .select("created_at")
    .eq("wa_phone", phone)
    .eq("direction", "in")
    .neq("msg_type", "reaction")
    .gte("created_at", new Date(dayAgo).toISOString())
    .limit(PUBLIC_DAILY_LIMIT + 1);

  // כשל בספירה לא אמור להשתיק אדם שמחפש דירה. פותחים, ומתעדים.
  if (error) {
    console.error("public rate count failed", error);
    return false;
  }

  const rows = data || [];
  if (rows.length > PUBLIC_DAILY_LIMIT) return true;

  const hourAgo = Date.now() - 60 * 60 * 1000;
  const lastHour = rows.filter((r) => Date.parse(r.created_at) >= hourAgo).length;
  return lastHour > PUBLIC_HOURLY_LIMIT;
}

/**
 * הודעת המכסה נשלחת פעם אחת לשעה ולא על כל הודעה: מי שחרג ממשיך לרוב לשלוח,
 * ובלי הבלם הזה הבלם עצמו היה הופך למנוע ההוצאה.
 */
async function limitNoticeAlreadySent(phone: string): Promise<boolean> {
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { data } = await supabase
    .from("whatsapp_messages")
    .select("id")
    .eq("wa_phone", phone)
    .eq("direction", "out")
    .in("body", [PUBLIC_LIMIT_MSG, PUBLIC_LIMIT_MSG_OLD])
    .gte("created_at", hourAgo)
    .limit(1);
  return !!(data && data.length);
}

async function loadPublicConversation(
  phone: string,
): Promise<PublicConversationState> {
  const BASE_COLS = "history, last_property_id, last_message_at, leads_created, leads_window_start";
  let { data, error } = await supabase
    .from("whatsapp_public_conversations")
    .select(`${BASE_COLS}, last_saved_search_id`)
    .eq("wa_phone", phone)
    .maybeSingle();
  // הפונקציה והמיגרציה נפרסות בשני workflows בלי סדר מובטח. עד שהעמודה
  // ‏(20270214091000) קיימת, select שלה נכשל - ושיחה שנטענת כריקה הייתה
  // מאבדת את ההיסטוריה ואת מונה הלידים. לכן נופלים לעמודות הישנות.
  if (error) {
    ({ data, error } = await supabase
      .from("whatsapp_public_conversations")
      .select(BASE_COLS)
      .eq("wa_phone", phone)
      .maybeSingle() as any);
  }

  const idleMs = PUBLIC_IDLE_RESET_HOURS * 60 * 60 * 1000;
  const stale = data?.last_message_at
    ? Date.now() - Date.parse(data.last_message_at) > idleMs
    : false;

  // מונה הלידים **אינו** מתאפס עם השיחה. שיחה שנשכחה מתחילה נקייה כדי שהבוט
  // לא יגרור הקשר של אתמול; התקרה קיימת כדי למנוע הצפה, ושתיקה של 12 שעות
  // היא בדיוק מה שמי שרוצה לעקוף אותה היה עושה.
  return {
    history: (!data || stale ? [] : (data.history as Anthropic.MessageParam[]) || []),
    last_property_id: (!data || stale ? null : data.last_property_id) || null,
    last_saved_search_id: (!data || stale ? null : data.last_saved_search_id) || null,
    leads_created: data?.leads_created || 0,
    leads_window_start: data?.leads_window_start || null,
  };
}

async function savePublicConversation(
  phone: string,
  conv: PublicConversationState,
): Promise<void> {
  const row = {
    wa_phone: phone,
    history: conv.history,
    last_property_id: conv.last_property_id,
    leads_created: conv.leads_created,
    leads_window_start: conv.leads_window_start,
    last_message_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  let { error } = await supabase.from("whatsapp_public_conversations").upsert({
    ...row,
    last_saved_search_id: conv.last_saved_search_id,
  }, { onConflict: "wa_phone" });
  // אותה נפילה לאחור כמו ב-load: עמודה שעוד לא קיימת לא מפילה את השמירה
  if (error) {
    ({ error } = await supabase.from("whatsapp_public_conversations")
      .upsert(row, { onConflict: "wa_phone" }));
  }
  if (error) console.error("public conversation save failed", error);
}

/* מאיפה הגיע/ה הפונה - לפי הודעת הפתיחה שהכפתור באתר ממלא מראש.
   ‏wa.me אינו מעביר שום פרמטר מלבד הטקסט, ולכן הטקסט הוא הסימן היחיד.
   הביטויים חייבים להופיע בהודעות הפתיחה ב-assets/home.js
   (‏GAB_HELLO, ‏renderEmptyBotLink) וב-FALLBACK_HELLO ב-assets/bot-link.js -
   ‏scripts/check_bot_entry.py מצליב, כי ניסוח מחדש של הודעה היה מעביר את
   כל הפניות שלה ל-direct בלי שום סימן. מי שמחק/ה את ההודעה המוכנה וכתב/ה
   משהו משלו/ה נספר/ת direct, וזה המחיר הידוע.
   ‏SITE_ENTRY_PHRASES משוכפל במיגרציה 20270214090000 (המילוי למפרע). */
const SITE_ENTRY_PHRASES: ReadonlyArray<[string, string]> = [
  ["מדף הבית", "homepage"],
  ["חיפשתי באתר", "search_empty"],
  ["הגעתי מהאתר", "site"],
];

/* תג המקור שחלונית גבריאלה (‏assets/gabriela-widget.js) מוסיפה בסוף ההודעה:
   "[site:property]". גובר על הביטויים, כי הוא אומר מאיזה **עמוד** (הביטוי
   "מדף הבית" נכתב רק בכרטיס שב-hero). ‏data-page בדפים חייב להופיע כאן -
   ‏scripts/check_bot_entry.py מצליב, וערך חדש כאן נכנס גם לאילוץ במסד
   (‏whatsapp_messages_public_entry_check). התג יורד מהטקסט לפני גבריאלה. */
const SITE_TAGS: Readonly<Record<string, string>> = {
  home: "homepage",
  property: "property",
  agent: "agent",
  agency: "agency",
  page: "site",
};
const SITE_TAG_RE = /\s*\[site:([a-z]{2,12})\]/;

/* תג השוק שאותה חלונית מוסיפה אחרי תג המקור: "[region:tel-aviv]" - השוק
   שהדף מציג (‏CityContext.market). לא נחתם במסד; הוא רק אומר לגבריאלה מאיזה
   אזור הפונה, כדי שלא תציג את עצמה כעוזרת של עפולה למי שהגיע/ה מתל אביב.
   ‏slug שאינו ברשימת השווקים (‏service-markets.ts) נזרק. יורד מהטקסט לפני
   גבריאלה, כמו תג המקור. */
const REGION_TAG_RE = /\s*\[region:([a-z][a-z0-9-]{1,30})\]/;

function regionLabelOf(text: string): string | null {
  const tag = text.match(REGION_TAG_RE);
  if (!tag) return null;
  return marketLabelsOf([tag[1]])[0] || null;
}

function siteEntryOf(text: string): string {
  const tag = text.match(SITE_TAG_RE);
  if (tag && SITE_TAGS[tag[1]]) return SITE_TAGS[tag[1]];
  for (const [phrase, entry] of SITE_ENTRY_PHRASES) {
    if (text.includes(phrase)) return entry;
  }
  return "direct";
}

/* מאיזו מודעה - שני מקורות, וזה שמגיע מ-Meta גובר:
   1. מודעת "שליחת הודעה בוואטסאפ" במטא (click-to-WhatsApp): Meta מצמידה
      להודעה הראשונה `referral` עם `source_type: "ad"` ו-`source_id` = מזהה
      המודעה. לא תלוי בטקסט, ולכן שורד גם מי שמחק/ה את ההודעה המוכנה.
      הכניסה נחתמת `ad` (לא "מהאתר" - הפונה לא עבר/ה באתר).
   2. מודעה שנחתה באתר: ‏assets/bot-link.js מוסיף להודעת הפתיחה
      "(מודעה <מקור>:<קמפיין>[:<גרסה>])" מה-UTM של דף הנחיתה. הכניסה נשארת
      לפי הכפתור (‏homepage וכו'), והקוד נשמר לצידה.
   התווים מוגבלים כאן ובמסד (‏whatsapp_messages_public_entry_ref_check): זה
   שם קמפיין, וטקסט חופשי של פונה אינו נכנס לעמודה הזו.
   ‏docs/whatsapp-public-bot.md, "מאיזו מודעה". */
const AD_REF_RE = /\(מודעה ([a-z0-9._-]{1,30}:[a-z0-9._-]{1,30}(?::[a-z0-9._-]{1,30})?)\)/;

function adEntryOf(msg: Record<string, any>, text: string): { entry: string | null; ref: string | null } {
  const r = msg?.referral;
  if (r && r.source_type === "ad" && /^\d{5,25}$/.test(String(r.source_id || ""))) {
    return { entry: "ad", ref: "meta:" + String(r.source_id) };
  }
  const m = text.match(AD_REF_RE);
  return { entry: null, ref: m ? m[1] : null };
}

/**
 * פונה שאינו סוכן/ת. הכול כאן קריאה בלבד: אין שמירת מדיה, אין כתיבה לנכסים,
 * ואין נגיעה בנתוני סוכנים — למעט מה שממילא פתוח באתר.
 */
async function handlePublicMessage(msg: Record<string, any>): Promise<void> {
  const from: string = msg.from;

  // הבדיקה קודמת לכל דבר שעולה כסף — תמלול, LLM — בדיוק כמו שגייטינג
  // המסלולים קודם לו בענף של הסוכנים.
  if (await publicRateExceeded(from)) {
    if (!(await limitNoticeAlreadySent(from))) {
      await replyCta(from, PUBLIC_LIMIT_MSG, "לאתר", SITE_BASE, null);
    }
    return;
  }

  let userText = "";

  switch (msg.type) {
    case "text":
      userText = msg.text?.body || "";
      break;

    case "audio":
    case "voice": {
      const media = msg.audio || msg.voice;
      const transcript = await transcribeAudio(media.id);
      if (!transcript) {
        await reply(from, "לא הצלחתי לשמוע את ההקלטה, גם אחרי ניסיון נוסף. אפשר לכתוב לי מה מחפשים?", null, { customer: true });
        return;
      }
      userText = transcript;
      await supabase.from("whatsapp_messages")
        .update({ body: transcript })
        .eq("wa_message_id", msg.id);
      break;
    }

    case "interactive":
      userText = msg.interactive?.button_reply?.title ||
        msg.interactive?.list_reply?.title || "";
      break;

    case "button":
      userText = msg.button?.text || "";
      break;

    // תמונות מפונה ציבורי אינן נשמרות. ‏storeImage כותבת ל-bucket של הנכסים
    // תחת תיקייה של סוכן/ת — לאלמוני אין כזו, ופתיחת אחסון לכל מי שיודע את
    // המספר היא בדיוק סוג הדלת שלא צריך לפתוח בשביל נוחות.
    default:
        await reply(
        from,
        "אני יודעת לקרוא הודעות טקסט והקלטות קוליות. מה מחפשים? (למשל: " +
          "\"3 חדרים בגבעתיים עד 3 מיליון\")",
        null,
        { customer: true },
      );
      return;
  }

  if (!userText.trim()) return;

  const conv = await loadPublicConversation(from);

  // היסטוריה ריקה = פנייה חדשה (גם אחרי 12 שעות שקט). זה מה שנספר בפאנל
  // "פניות לגבריאלה" ב-crm, ולכן נחתם עכשיו: ה-body נמחק אחרי 30 יום.
  if (!conv.history.length) {
    const ad = adEntryOf(msg, userText);
    const stamp: Record<string, string> = { public_entry: ad.entry || siteEntryOf(userText) };
    if (ad.ref) stamp.public_entry_ref = ad.ref;
    let { error } = await supabase.from("whatsapp_messages").update(stamp).eq("wa_message_id", msg.id);
    // עמודה או ערך שעוד לא במסד (הפונקציה נפרסה לפני המיגרציה): חותמים
    // לפחות את מה שהיה נחתם קודם, ולא מאבדים את הפנייה.
    // עמוד שעוד אינו באילוץ (‏property / agent / agency) נחתם 'site' - מהאתר.
    if (error) {
      const entry = siteEntryOf(userText);
      const legacy = ["homepage", "search_empty", "site", "direct"].includes(entry) ? entry : "site";
      ({ error } = await supabase.from("whatsapp_messages")
        .update({ public_entry: legacy }).eq("wa_message_id", msg.id));
    }
    if (error) console.error("public entry stamp failed", error);
  }
  // הקוד נחתם; לגבריאלה הוא רעש, והיא עלולה לצטט אותו לפונה.
  const marketLabel = regionLabelOf(userText);
  userText = userText.replace(AD_REF_RE, "").replace(SITE_TAG_RE, "").replace(REGION_TAG_RE, "").trim() || userText;
  // השוק נשאר בטקסט שנשמר בהיסטוריה (ולא רק בהקשר של התור, שאינו נשמר):
  // בתור השני, "יש 3 חדרים עד 3 מיליון?" בלי עיר עדיין יודע מאיזה אזור הפונה.
  if (marketLabel) userText += ` (הגעתי מדף השוק "${marketLabel}" באתר)`;

  let answer: string;
  let shareContact = false;
  try {
    ({ text: answer, shareContact } = await runPublicTurn({
      supabase,
      conv,
      userText,
      waPhone: from,
      profileName: msg._profile_name || null,
      marketLabel,
    }));
  } catch (err) {
    console.error("public turn failed", err);
    await supabase.from("whatsapp_messages")
      .update({ error: String((err as Error)?.message || err) })
      .eq("wa_message_id", msg.id);
    // נשמר גם בכשל: אם הכלי הספיק לפתוח ליד לפני שהתור נפל, המונה שלו כבר
    // עלה — ותקרה שנשכחת בכל שגיאה אינה תקרה.
    await savePublicConversation(from, conv);
    await replyAfterLlmFailure(from, null, err, String(msg.id || ""));
    return;
  }

  await savePublicConversation(from, conv);
  // ריק = התור נגמר בהודעת כפתורים שכבר נשלחה (offer_save_search)
  if (answer) await reply(from, answer, null, { customer: true });

  // ההצעה לשמור את גבריאלה באנשי הקשר - בעיקר אחרי שמירת חיפוש, ולעולם לא
  // באותו תור שבו נשלחו הכפתורים: הכרטיס היה דוחף אותם למעלה, רגע לפני
  // שלוחצים. ‏runPublicTurn מחליט מתי (‏shareContact).
  if (shareContact && answer) await maybeShareContactCard(from);
}

// ---------------------------------------------------------------------------
// גבריאלה באנשי הקשר
// ---------------------------------------------------------------------------

// המספר הציבורי של גבריאלה לגולשים (מ-10.11.2026) - אותו מספר כמו NUMBER
// ב-assets/bot-link.js. זה מה שכרטיס איש הקשר נושא: הכרטיס אומר "כך תמצאו
// אותי בחיפוש הבא", והחיפוש הבא הוא במספר הציבורי.
//
// שני הסודות הולכים יחד. בלי שניהם - המספר של הסוכנים, כמו לפני הפיצול.
// מזהה בלי מספר להצגה הוא טעות תצורה: הבוט היה עונה מהמספר הציבורי ומחלק
// כרטיס עם המספר של הסוכנים, פעם אחת לכל טלפון ובלי תיקון. אז בלי כרטיס
// בכלל, ושורה ביומן.
const PUBLIC_DISPLAY_PHONE = (Deno.env.get("WHATSAPP_PUBLIC_DISPLAY_NUMBER") || "").replace(/\D/g, "");
const PUBLIC_ASSISTANT_PHONE = publicNumberConfigured()
  ? PUBLIC_DISPLAY_PHONE           // שניהם, או בלי כרטיס
  : ASSISTANT_PHONE;               // מספר אחד, כמו לפני הפיצול - גם אם מישהו הגדיר רק מספר להצגה
if (publicNumberConfigured() !== !!PUBLIC_DISPLAY_PHONE) {
  console.error("WHATSAPP_PUBLIC_PHONE_NUMBER_ID and WHATSAPP_PUBLIC_DISPLAY_NUMBER must be set together: " +
    (publicNumberConfigured() ? "Gabriela's contact card is disabled until the display number is set" : "the display number is ignored until the phone number id is set"));
}
const CONTACT_CARD_NOTE =
  "ועוד משהו קטן - שווה לשמור אותי באנשי הקשר 📇 ככה יהיה קל למצוא אותי " +
  "בחיפוש הבא: פשוט לכתוב לי מה מחפשים.";

/**
 * כרטיס איש קשר של גבריאלה, **פעם אחת למספר** - לא לשיחה. מי שכבר קיבל/ה
 * אותו לא צריך/ה אותו שוב, וכרטיס בכל שיחה הוא ספאם.
 *
 * ‏"פעם אחת" נבדק ביומן (`whatsapp_messages`, ‏msg_type `contacts`) ולא בעמודה
 * חדשה - היומן ממילא רושם כל הודעה יוצאת, ומקור אמת שני היה מתפצל ממנו.
 */
async function maybeShareContactCard(phone: string): Promise<void> {
  if (!PUBLIC_ASSISTANT_PHONE) return;
  // "פעם אחת" - לכל **מספר** שהכרטיס נושא (הגוף כולל אותו): מי שקיבל/ה את
  // הכרטיס עם המספר של הסוכנים לפני הפיצול מקבל/ת פעם אחת את החדש.
  const { data: sent } = await supabase
    .from("whatsapp_messages")
    .select("id")
    .eq("wa_phone", phone)
    .eq("direction", "out")
    .eq("msg_type", "contacts")
    .ilike("body", `%${PUBLIC_ASSISTANT_PHONE}%`)
    .limit(1);
  if (sent && sent.length) return;

  await reply(phone, CONTACT_CARD_NOTE, null, { customer: true });
  const body = `גבריאלה - שוק נדל"ן (+${PUBLIC_ASSISTANT_PHONE})`;
  try {
    const waMessageId = await sendContactCard(phone, {
      name: "גבריאלה",
      company: "שוק נדל\"ן",
      phoneDigits: PUBLIC_ASSISTANT_PHONE,
      url: "https://shuknadlan.co.il",
    });
    await supabase.from("whatsapp_messages").insert({
      ...senderStamp(),
      wa_message_id: waMessageId,
      direction: "out",
      wa_phone: phone,
      msg_type: "contacts",
      body,
      status: waMessageId ? "sent" : null,
    });
  } catch (err) {
    console.error("contact card send failed", err);
    // נרשם עם השגיאה, ולכן לא יישלח שוב: ההזמנה כבר יצאה בטקסט, וניסיון
    // חוזר בכל חיפוש היה מוסיף אותה שוב ושוב בלי הכרטיס.
    await supabase.from("whatsapp_messages").insert({
      ...senderStamp(),
      direction: "out",
      wa_phone: phone,
      msg_type: "contacts",
      body,
      error: String((err as Error)?.message || err),
    });
  }
}

/**
 * הראשון מבין הקודים שיש לו בקשת אימות כניסה פתוחה (לא אומתה, בתוקף) **של מי שהנייד ששלח רשום בכרטיס
 * שלו/ה**, כדי שקוד של אחר/ת לא יקבל תשובה שמגלה שהוא קיים. כשל בקריאה = אין.
 */
async function waitingLoginCode(from: string, codes: string[]): Promise<string | null> {
  if (!codes.length) return null;
  const { data: members, error: memberErr } = await supabase.from("agency_members").select("user_id")
    .eq("phone_e164", from).eq("active", true).not("user_id", "is", null);
  if (memberErr) console.error("login code member lookup failed", memberErr.message);
  const users = (members ?? []).map((m) => String(m.user_id));
  if (!users.length) return null;
  const { data, error } = await supabase.from("wa_login_verifications").select("nonce").in("nonce", codes)
    .in("user_id", users)
    .is("verified_at", null).gt("requested_at", new Date(Date.now() - LOGIN_CODE_TTL_MS).toISOString());
  if (error) console.error("login code lookup failed", error.message);
  const waiting = new Set((data ?? []).map((r) => String(r.nonce)));
  return codes.find((c) => waiting.has(c)) ?? null;
}

/** מה שאותו מספר כתב בזמן התוקף של הקוד, האחרון קודם. */
async function recentLoginTexts(from: string): Promise<string[]> {
  const { data, error } = await supabase.from("whatsapp_messages").select("body")
    .eq("wa_phone", from).eq("direction", "in").eq("msg_type", "text")
    .gt("created_at", new Date(Date.now() - LOGIN_CODE_TTL_MS).toISOString())
    .order("created_at", { ascending: false }).limit(20);
  if (error) console.error("recent login texts failed", error.message);
  return (data ?? []).map((r) => String(r.body ?? ""));
}

/**
 * הודעת פתיחה של גבריאלה מיד אחרי אימות כניסה מוצלח, פעם אחת, למי שעוד לא
 * מדבר/ת איתה (‏login-welcome.ts). אחרי תשובת האימות, וכל כשל נבלע.
 */
async function maybeWelcomeAfterLogin(from: string, nonce: string): Promise<void> {
  try {
    const { data: agent } = await supabase.from("agency_members")
      .select("id, user_id, display_name, tier, active, billing_status")
      .eq("phone_e164", from).maybeSingle();
    if (!agent?.user_id) return;
    // הצלחה נקראת מהמסד ולא מנוסח התשובה: הקוד הזה, של המשתמש/ת הזה/ו, אומת
    // ממש עכשיו. קוד ישן שאומת פעם (6 ספרות, וההיסטוריה גדלה) אינו הצלחה.
    const { data: ver } = await supabase.from("wa_login_verifications")
      .select("id").eq("nonce", nonce).eq("user_id", agent.user_id)
      .gt("verified_at", new Date(Date.now() - 2 * 60_000).toISOString()).limit(1);
    if (!ver?.length) return;
    if (whatsappAgentBlock({
      active: agent.active === true,
      tier: agent.tier == null ? null : String(agent.tier),
      billing_status: agent.billing_status == null ? null : String(agent.billing_status),
    })) return;
    const { count } = await supabase.from("properties")
      .select("id", { count: "exact", head: true }).eq("agent_id", agent.id);
    const text = loginWelcomeText(firstName(agent.display_name), (count ?? 0) > 0);
    // השורה היא "גבריאלה מחוברת" (whatsapp_done במדריך), והיא גם ה"פעם אחת":
    // on conflict do nothing מחזיר שורה רק כשנוצרה עכשיו. שורה קיימת (כבר
    // מדברים עם גבריאלה, או תור מקביל) = לא שולחים, ובלי שגיאת מפתח ביומן.
    // ההודעה נכנסת להיסטוריה, כדי שבתור הבא גבריאלה תדע שביקשה את הנכס.
    const { data: created, error: insErr } = await supabase.from("whatsapp_conversations")
      .upsert({
        agent_id: agent.id,
        wa_phone: from,
        history: appendOpsHistory([], text, LOGIN_WELCOME_HISTORY_NOTE),
      }, { onConflict: "agent_id", ignoreDuplicates: true })
      .select("agent_id");
    if (insErr) console.error("login welcome: conversation insert failed", insErr.code);
    if (insErr || !created?.length) return;
    if (!(await sendReply(from, text, agent.id))) {
      // לא יצאה: השורה יורדת, כדי שהכניסה הבאה תנסה שוב ושהחיבור לא ייספר.
      const { error: delErr } = await supabase.from("whatsapp_conversations")
        .delete().eq("agent_id", agent.id).eq("history_version", 0);
      if (delErr) console.error("login welcome: rollback failed", delErr.code);
    }
  } catch (err) {
    console.error("login welcome failed", err);
  }
}

/**
 * האם גבריאלה כבר הציגה את עצמה לסוכן/ת. ההיסטוריה של הסוכנים אינה מתאפסת,
 * ולכן "היסטוריה ריקה" הייתה מציגה אותה רק לסוכנים חדשים - ולא לאלה שהכירו
 * את העוזר בלי שם. היומן אומר אם השם כבר נאמר אי פעם.
 */
async function assistantIntroduced(agentId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("whatsapp_messages")
    .select("id")
    .eq("agent_id", agentId)
    .eq("direction", "out")
    .is("error", null)
    .ilike("body", "%גבריאלה%")
    .limit(1);
  // בכשל קריאה - לא להציג שוב. היכרות כפולה מביכה יותר מהיכרות שנדחתה בתור.
  if (error) return true;
  return !!(data && data.length);
}

// ---------------------------------------------------------------------------
// טיפול בהודעה בודדת
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// אלבומים
// ---------------------------------------------------------------------------

// חלון השקט שאחריו רצף הודעות נחשב גמור. נמדד (30 יום): 190 הודעות הגיעו
// 0-4 שניות אחרי הקודמת - אלבומים ומודעות מועברות - **אף אחת** בין 4 ל-5,
// ומשם רק הקלדה ידנית. כל הודעה פותחת חלון משלה, כך שהחלון נמדד מהאחרונה.
// מיגרציה 20270115099000.
const BURST_WAIT_MS = 4000;

// ‏**טקסט מוקלד מחכה פחות** (14.10.2026). ההמתנה של 4 שניות נוספה לכל
// הודעה, כולל ה-98% שאחריהן לא הגיע דבר - והייתה רבע מזמן התגובה של
// גבריאלה (חציון 16.5 שניות). נמדד (30 יום): מתוך ~1,500 הודעות טקסט, קול
// וכפתור, 50 בלבד קיבלו הודעה נוספת תוך 4 שניות, ו-29 מהן תוך 1.5. אלבום,
// מסמך והודעה מועברת - וכל רצף שכבר יש בו תמונות - ממשיכים לחכות 4 שניות.
const QUICK_BURST_WAIT_MS = 1500;

// ‏**ותמונה - 3 שניות** (17.10.2026). אחרי 1.5 לטקסט, החציון אצל הסוכנים ירד
// רק ב-1.4 שניות, כי חלק גדול מההודעות הן תמונות נכסים שחיכו 4. נמדד (30
// יום): 661 מתוך 662 פערים בין תמונה לתמונה באותו אלבום - עד 2.5 שניות, והארוך
// מתחת ל-3. הסיכון: טקסט שמגיע 3-4 שניות אחרי התמונה האחרונה (3 בחודש) נענה
// בנפרד. הודעה מועברת ומסמך נשארים 4.
const IMAGE_BURST_WAIT_MS = 3000;
const QUICK_BURST_TYPES = new Set(["text", "audio", "interactive", "button", "location"]);

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function freshPendingImages(agentId: string): Promise<string[]> {
  const { data } = await supabase.from("whatsapp_conversations")
    .select("pending_images").eq("agent_id", agentId).maybeSingle();
  return (data?.pending_images as string[]) || [];
}

/**
 * נשלחה עוד הודעה ליד זו. הקלטה ותמונה נכנסות לרצף רק אחרי ההורדה והתמלול שלהן, אבל ביומן הן כבר בהגעה.
 * בשגיאה true: מחכים כמו קודם, ולא עונים פעמיים.
 */
async function sentNearby(phone: string, waId: string, arrivedAt: number): Promise<boolean> {
  const { data, error } = await supabase.from("whatsapp_messages").select("id")
    .eq("wa_phone", phone).eq("direction", "in").neq("wa_message_id", waId)
    .gte("created_at", new Date(arrivedAt - 5000).toISOString()).limit(1);
  return !!error || !!data?.length;
}

/** חותמת התמונה הממתינה האחרונה. null אם אין חותמת או שהעמודה חסרה: נשאר חלון האלבום. */
async function newestPendingImageAt(agentId: string): Promise<number | null> {
  const { data, error } = await supabase.from("whatsapp_conversations")
    .select("pending_image_at").eq("agent_id", agentId).maybeSingle();
  if (error) return null;
  const ats = (data?.pending_image_at as string[] | null) || [];
  let newest = Number.NEGATIVE_INFINITY;
  for (const stamp of ats) {
    const n = Date.parse(String(stamp || ""));
    if (Number.isFinite(n) && n > newest) newest = n;
  }
  return Number.isFinite(newest) ? newest : null;
}

/**
 * שעון שנשאר אחרי תור בלי מודל (אלבום בלי טקסט) לא נצבע על ההודעה הבאה.
 * אם בינתיים נכנס טקסט, השעון שלו נשאר: הוא כבר אוחד איתו.
 */
async function releaseOrphanClock(agentId: string): Promise<void> {
  const { data, error } = await supabase.from("whatsapp_conversations")
    .select("pending_texts").eq("agent_id", agentId).maybeSingle();
  if (error) return;
  const pending = (data?.pending_texts as string[] | null) || [];
  if (pending.some((t) => String(t || "").trim())) return;
  clearTurnClock(agentId);
}

/** מתי נכנסה הממתינה הוותיקה ביותר (מיגרציה 20270906090000), או null. */
async function pendingImagesSince(agentId: string): Promise<number | null> {
  const { data } = await supabase.from("whatsapp_conversations")
    .select("pending_images_since").eq("agent_id", agentId).maybeSingle();
  const at = Date.parse(String(data?.pending_images_since || ""));
  return Number.isFinite(at) ? at : null;
}

/**
 * ‏**מה שהוובהוק עשה בלי המודל נכנס להיסטוריה** (27.10.2026). הצירוף, השאלה
 * וההסרה יוצאים מכאן ולא מגבריאלה, ולכן היא לא ראתה אותם: צילום מסך צורף
 * ל"משרד בגולד סנטר" ב-12:23, ושלוש פעמים אחר כך היא אמרה לסוכן "הצילום לא
 * צורף לאף נכס" - בביטחון, בזמן שהוא היה באתר. זוג user/assistant כמו
 * ‏`rememberForBot` ב-`twilio-voice`, כדי שהסדר יישאר תקין. הקורא שומר.
 */
function rememberPhotoAction(conv: ConversationState, text: string): void {
  conv.history = [
    ...conv.history,
    { role: "user", content: "[הודעת מערכת, לא נכתבה בידי הסוכן/ת: טיפול בתמונות שהסוכן/ת שלח/ה]" },
    { role: "assistant", content: text },
  ];
}

/** לחיצה על כפתור מחיקה או הסכם. בלי זה גבריאלה לא רואה מה הוובהוק כבר עשה. */
function rememberListingAction(conv: ConversationState, text: string): void {
  conv.history = [
    ...conv.history,
    { role: "user", content: "[הודעת מערכת, לא נכתבה בידי הסוכן/ת: לחיצה על כפתור אישור]" },
    { role: "assistant", content: text },
  ];
}

/**
 * התמונה האחרונה באלבום: צירוף לנכס הפעיל בשיחה, או שאלה לאיזה נכס.
 *
 * ‏**אף פעם לא שתיקה.** עד כאן, בלי נכס פעיל, התמונות נשמרו בצד בלי מילה
 * (7 תמונות ב-20.9 לא קיבלו שום תשובה), והסוכן/ת לא ידע/ה אם הן הגיעו.
 */
async function attachPendingImages(
  agentId: string,
  from: string,
  property: { id: string; title: string },
  conv: ConversationState,
): Promise<boolean> {
  const { data: taken } = await supabase.rpc("whatsapp_pending_images_take", { p_agent_id: agentId });
  const urls = (taken as string[]) || [];
  if (!urls.length) return false; // טקסט מקביל כבר לקח אותן, והוא עונה עליהן
  const { data: total, error } = await supabase.rpc("property_images_append", {
    p_property_id: property.id, p_agent_id: agentId, p_urls: urls,
  });
  if (error || total == null) {
    console.error("property images append failed", error);
    // ההחזרה לרשימה: עדיף שיישארו ממתינות מאשר ייעלמו
    for (const u of urls) {
      await supabase.rpc("whatsapp_pending_image_add", { p_agent_id: agentId, p_phone: from, p_url: u });
    }
    await reply(from, `לא הצלחתי לצרף את התמונות ל"${property.title}". הן שמורות בצד - אפשר לכתוב לאיזה נכס לצרף.`, agentId);
    return true;
  }
  const added = urls.length === 1 ? "נוספה תמונה אחת" : `נוספו ${urls.length} תמונות`;
  const text = `📸 ${added} ל"${property.title}" (${total} בסך הכול).`;
  await reply(from, text, agentId);
  // טיוטה שעוד לא נבחר לה יעד: השאלה חוזרת גם כשהתמונות צורפו בלי המודל
  const ask = await destinationReminder(supabase, agentId, property.id).catch((err) => {
    console.error("destination reminder failed", err);
    return [];
  });
  if (ask.length) await sendOutbox(from, ask, agentId);
  // המיקום ברשימה, כדי ש"תמחקי את מה שנוסף" יגיע ל-manage_images בלי ניחוש
  const from1 = Number(total) - urls.length + 1;
  rememberPhotoAction(conv,
    `${text} (נכס ${property.id}, תמונות ${from1}-${total}. ` +
      "צורפו אוטומטית, בלי שהסוכן/ת אישר/ה. להסרה: manage_images עם remove ומספרים אלה.)" +
      (ask.length ? " הנכס עוד לא מפורסם, ויצאה שוב ההודעה שבה בוחרים לאן לפרסם." : ""));
  conv.last_property_id = property.id;
  return true;
}

// ‏**תמונות אחרי הפסקה - שואלים, לא מצרפים** (17.10.2026). סוכן/ת שמתחיל/ה
// נכס חדש בתמונות, שעה אחרי שהכניס/ה נכס אחר, קיבל/ה את התמונות על הנכס
// הקודם. נמדד (60 יום, הפער שלפני אלבום של סוכן/ת): 63 עד 5 דקות (המשך של
// אותו נכס), 6 בין 5 ל-15, ו-10 מעל 15 דקות. מעל 20 דקות של שקט - כפתורים.
const PHOTO_ASK_GAP_MS = 20 * 60 * 1000;
// הודעות נכנסות שהפער ביניהן עד דקה הן אותו רצף (האלבום, וה-unsupported שלפניו)
const PHOTO_RUN_LINK_MS = 60 * 1000;
const PHOTO_ASK_MARK = "או שזה נכס חדש?";
const PHOTO_BTN_RE = /^pimg:(p|n|d)(?::([0-9a-f-]{36}))?$/;

/**
 * האם האלבום הזה פותח את השיחה מחדש: לפני הרצף הנכנס הנוכחי היה שקט של
 * יותר מ-`PHOTO_ASK_GAP_MS`, או שההודעה האחרונה לפניו היא השאלה עצמה ועוד
 * לא נענתה (אלבום שני אחרי השאלה אינו "המשך" של הנכס הקודם).
 */
async function photoBurstNeedsAsk(from: string): Promise<boolean> {
  const { data } = await supabase.from("whatsapp_messages")
    .select("direction, body, created_at").eq("wa_phone", from)
    .order("created_at", { ascending: false }).limit(80);
  const rows = (data || []) as { direction: string; body: string | null; created_at: string }[];
  if (!rows.length) return false;
  let t = Date.parse(rows[0].created_at);
  for (let i = 1; i < rows.length; i++) {
    const at = Date.parse(rows[i].created_at);
    if (rows[i].direction === "in" && t - at <= PHOTO_RUN_LINK_MS) {
      t = at;
      continue;
    }
    if (rows[i].direction === "out" && String(rows[i].body || "").includes(PHOTO_ASK_MARK)) return true;
    return t - at > PHOTO_ASK_GAP_MS;
  }
  return false; // אין היסטוריה לפני הרצף - וגם אין נכס קודם
}

/**
 * "📎 לנכס הקודם" / "🏠 נכס חדש" (‏`pimg:p:<id>` / `pimg:n`). המזהה נבדק לפני
 * הכותרת, כמו כל כפתור אחר כאן: הכותרת לבדה אינה אומרת על איזה נכס עונים.
 */
async function photoButtonReply(
  agentId: string,
  from: string,
  conv: ConversationState,
  buttonId: string,
): Promise<boolean> {
  const m = PHOTO_BTN_RE.exec(buttonId || "");
  if (!m) return false;
  const pending = await freshPendingImages(agentId);
  if (m[1] === "p") {
    const { data: property } = await supabase.from("properties")
      .select("id, title").eq("id", m[2] || "").eq("agent_id", agentId).maybeSingle();
    if (!property) {
      await reply(from, "לא מצאתי את הנכס הזה אצלך. לאיזה נכס לצרף? אפשר לכתוב כתובת או מספר מודעה.", agentId);
      return true;
    }
    if (!(await attachPendingImages(agentId, from, property, conv))) {
      await reply(from, `התמונות כבר שויכו. אם חסרות ב"${property.title}" - אפשר לשלוח אותן שוב.`, agentId);
      return true;
    }
    await saveConversation(agentId, from, conv);
    return true;
  }
  // ‏"🗑 לא לשום נכס": צילום מסך, מסמך, תמונה שנשלחה בטעות. הן יורדות
  // מהרשימה ולא יצורפו לשום נכס - לא לקודם, וגם לא לחדש הבא (27.10.2026).
  if (m[1] === "d") {
    const { data: taken } = await supabase.rpc("whatsapp_pending_images_take", { p_agent_id: agentId });
    const n = ((taken as string[]) || []).length;
    const text = n
      ? `👍 ${n === 1 ? "התמונה לא תצורף" : `${n} התמונות לא יצורפו`} לשום נכס.`
      : "אין תמונות שממתינות לשיוך.";
    await reply(from, text, agentId);
    if (n) {
      rememberPhotoAction(conv, `${text} (הוסרו מהרשימה הממתינה לבקשת הסוכן/ת.)`);
      await saveConversation(agentId, from, conv);
    }
    return true;
  }
  // ‏**לחיצה מאוחרת** (24.10.2026): הסוכן/ת כבר כתב/ה את פרטי הנכס החדש,
  // הנכס נפתח עם התמונות, ורק אז נלחץ "נכס חדש" - והתשובה "מה הנכס?" שאלה
  // על נכס שכבר קיים (19.10). בלי תמונות ממתינות אין מה לשאול: לא נוגעים
  // ב-last_property_id (הוא כבר הנכס החדש) ואומרים איפה התמונות.
  if (!pending.length) {
    const { data: recent } = await supabase.from("properties")
      .select("title").eq("agent_id", agentId)
      .gte("created_at", new Date(Date.now() - PHOTO_ASK_GAP_MS).toISOString())
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    await reply(
      from,
      recent
        ? `הנכס החדש כבר נפתח עם התמונות: "${recent.title}" 🏠`
        : "התמונות כבר שויכו. לנכס חדש - סוג, עסקה ומחיר (וכתובת אם יש).",
      agentId,
    );
    return true;
  }
  // נכס חדש: "הנכס האחרון" מתנקה, כדי שהתור הבא לא יצרף אליו, והתמונות
  // נשארות ממתינות - יצירת הנכס מצרפת אותן (agent.ts, create_property).
  // הסוכן/ת אישר/ה אותן עכשיו, ולכן הן נלקחות ומוחזרות: ‏`pending_images_since`
  // מתחיל מחדש, ו-create_property לא יעצור עליהן כ"ותיקות" ויישאל שוב.
  const { data: confirmed } = await supabase.rpc("whatsapp_pending_images_take", { p_agent_id: agentId });
  for (const u of (confirmed as string[]) || []) {
    await supabase.rpc("whatsapp_pending_image_add", { p_agent_id: agentId, p_phone: from, p_url: u });
  }
  conv.last_property_id = null;
  rememberPhotoAction(conv, "הסוכן/ת לחץ/ה \"🏠 נכס חדש\": התמונות הממתינות שייכות לנכס החדש שייפתח.");
  await saveConversation(agentId, from, conv);
  await reply(
    from,
    "מעולה, נכס חדש 🏠 התמונות שמורות בצד. מה הנכס? סוג, עסקה ומחיר (וכתובת אם יש), ואפתח אותו עם התמונות.",
    agentId,
  );
  return true;
}

async function flushImageBatch(
  agentId: string,
  from: string,
  conv: ConversationState,
  count: number,
): Promise<void> {
  // תמונות שממתינות מלפני הרצף הזה נשארות ברשימה. הגיל רק קובע אם
  // מצרפים אוטומטית או שואלים. לא מוחקים אותן.
  const since = await pendingImagesSince(agentId);
  const olderWaiting = since != null && Date.now() - since > PHOTO_ASK_GAP_MS;

  const { data: owned } = await supabase.from("properties")
    .select("id, title, property_type, street, listing_number, price, floor, updated_at")
    .eq("agent_id", agentId)
    .in("status", ["active", "unpublished", "sold", "rented"])
    .order("updated_at", { ascending: false })
    .limit(40);
  const candidates = ((owned || []) as PhotoCandidate[]);
  const last = candidates.find((c) => c.id === conv.last_property_id);
  const sinceIso = new Date(Date.now() - PHOTO_ASK_GAP_MS).toISOString();
  // שש ההודעות האחרונות בחלון, לא שש הראשונות. הסדר חוזר לכרונולוגי.
  const { data: recentIn } = await supabase.from("whatsapp_messages")
    .select("body, created_at")
    .eq("wa_phone", from)
    .eq("direction", "in")
    .gte("created_at", sinceIso)
    .order("created_at", { ascending: false })
    .limit(6);
  const recentText = photoContextText(
    ((recentIn || []) as { body: string | null; created_at: string }[]).slice().reverse().map((row) => ({
      role: "user",
      content: row.body,
      at: row.created_at,
    })),
    Date.now(),
    PHOTO_ASK_GAP_MS,
  );
  const choice = choosePhotoTarget({
    lastId: conv.last_property_id,
    candidates,
    recentText,
    lastUpdatedAt: last?.updated_at || null,
    now: Date.now(),
    idleMs: PHOTO_ASK_GAP_MS,
    conversationIdle: olderWaiting || await photoBurstNeedsAsk(from),
  });
  if (choice.kind === "attach") {
    const property = candidates.find((c) => c.id === choice.id);
    if (property && await attachPendingImages(agentId, from, property, conv)) {
      await saveConversation(agentId, from, conv);
    }
    return;
  }
  const lead = photoAskLead(count, since, Date.now(), PHOTO_ASK_GAP_MS);
  if (choice.ids.length) {
    const body = formatForWhatsapp(
      `📸 ${lead}. לאיזה נכס לצרף? ${PHOTO_ASK_MARK}`);
    const titleMax = choice.ids.length + 2 <= 3 ? 20 : 24;
    const rows: { id: string; title: string; description?: string }[] = choice.ids.slice(0, 8).map((id) => {
      const c = candidates.find((x) => x.id === id);
      return { id: `pimg:p:${id}`, title: clipTitle(c?.title || "נכס", titleMax), description: c ? photoRowNote(c) : "" };
    });
    rows.push({ id: "pimg:n", title: "נכס חדש" });
    rows.push({ id: "pimg:d", title: "לא לשום נכס" });
    let waMessageId: string | null = null;
    let sendError: string | null = null;
    try {
      waMessageId = rows.length <= 3
        ? await sendButtons(from, body, rows.slice(0, 3))
        : await sendList(from, body, "בחירת נכס", "נכסים", rows.slice(0, 10));
    } catch (err) {
      sendError = String((err as Error)?.message || err);
      console.error("photo ask buttons failed", err);
    }
    await supabase.from("whatsapp_messages").insert({
      ...senderStamp(),
      wa_message_id: waMessageId, direction: "out", wa_phone: from, agent_id: agentId,
      msg_type: "interactive", body: `${body}\n[${rows.map((b) => b.title).join(" | ")}]`,
      status: waMessageId ? "sent" : null, error: sendError,
    });
    if (sendError) {
      await reply(from, `${body} אפשר לכתוב את שם הנכס, "נכס חדש", או "לא שייכות".`, agentId);
    }
    rememberPhotoAction(conv,
      `${body} (נשאל לפי שם הנכס; התמונות לא צורפו עד תשובה. "לא שייכות" = discard_pending_images.)`);
    await saveConversation(agentId, from, conv);
    return;
  }

  const text = `📸 ${lead}. לאיזה נכס לצרף? אפשר לכתוב כתובת או מספר מודעה, ` +
    "או לכתוב את פרטי נכס חדש (סוג, עסקה ומחיר) ואפתח אותו עם התמונות. " +
    "תמונה שלך? כתוב/כתבי \"תמונת פרופיל\". לא לשום נכס? כתוב/כתבי \"לא שייכות\".";
  await reply(from, text, agentId);
  rememberPhotoAction(conv, `${text} (התמונות לא צורפו לשום נכס עד תשובה.)`);
  await saveConversation(agentId, from, conv);
}

const WA_STOP_WORDS = new Set(["הפסק", "הפסקה", "wa_stop"]);

/** הודעה שהיא רק מילת ההפסקה, או לחיצה על כפתור ההפסקה בתבנית. */
function isWhatsappStop(msg: Record<string, any>): boolean {
  const raw = msg.type === "button"
    ? String(msg.button?.payload || msg.button?.text || "")
    : msg.type === "interactive"
    ? String(msg.interactive?.button_reply?.id || msg.interactive?.button_reply?.title || "")
    : msg.type === "text" && !forwardedPrefix(msg)
    ? String(msg.text?.body || "")
    : "";
  const token = raw.replace(/[\u200e\u200f\u202a-\u202e]/g, "").trim();
  return WA_STOP_WORDS.has(token);
}

/** אותו כיבוי ערוץ כמו 131050. אחריו כפתור למסך שמפעיל מחדש. */
async function applyWhatsappStop(agentId: string, from: string): Promise<void> {
  const { error } = await supabase.rpc("notification_push_opt_out", { p_agent_id: agentId });
  if (error) {
    console.error("whatsapp stop failed", error.message);
    await reply(from, "לא הצלחתי להפסיק את ההתראות כרגע. אפשר לכבות אותן במסך התראות והודעות.", agentId);
    return;
  }
  await sendOutbox(from, [{
    kind: "cta",
    body: "ההתראות בוואטסאפ הופסקו. להפעלה מחדש:",
    label: ctaLabel("/crm?goto=accNotifPrefs"),
    url: absoluteUrl(SITE_BASE, "/crm?goto=accNotifPrefs"),
  }], agentId);
}

type CadenceApplyRow = {
  enabled?: boolean;
  changed?: boolean;
  needs_confirm?: boolean;
  expired?: boolean;
  choice?: string | null;
  notif_type?: string | null;
  cadences?: Record<string, string> | null;
  off_types?: string[] | null;
  daily_hour?: number;
  hours?: number[];
};

async function applyCadence(
  agentId: string,
  type: string | null,
  event: string,
  choice: string | null,
): Promise<{ row: CadenceApplyRow | null; error: boolean }> {
  const { data, error } = await supabase.rpc("notif_cadence_apply", {
    p_agent: agentId,
    p_type: type,
    p_event: event,
    p_choice: choice,
  });
  const row = (Array.isArray(data) ? data[0] : data) as CadenceApplyRow | null;
  return { row, error: !!error };
}

function cadenceHours(row: CadenceApplyRow | null): number[] {
  return Array.isArray(row?.hours) ? row.hours.map(Number) : [9, 13, 17];
}

async function sendCadenceDisabled(agentId: string, from: string): Promise<void> {
  await sendOutbox(from, [{
    kind: "cta",
    body: "אפשר תמיד לשנות את זה גם במערכת.",
    label: CADENCE_SAVED_CTA,
    url: absoluteUrl(SITE_BASE, withClick(CADENCE_PATH, "lead_cadence")),
  }], agentId);
}

async function sendCadenceTypeList(
  agentId: string,
  from: string,
  row: CadenceApplyRow | null,
  first: string | null,
): Promise<void> {
  const rows = typeListRows(first, row?.cadences || {}, row?.off_types || []);
  let waMessageId: string | null = null;
  try {
    waMessageId = await sendList(from, CADENCE_TYPES_BODY, CADENCE_TYPE_BUTTON, "סוגי התראות", rows);
  } catch (err) {
    console.error("cadence type list failed", err);
  }
  await supabase.from("whatsapp_messages").insert({
    ...senderStamp(),
    wa_message_id: waMessageId,
    direction: "out",
    wa_phone: from,
    agent_id: agentId,
    msg_type: "interactive",
    body: CADENCE_TYPES_BODY,
    status: waMessageId ? "sent" : null,
  });
}

async function sendCadenceOptions(
  agentId: string,
  from: string,
  typeId: string,
  row: CadenceApplyRow | null,
): Promise<void> {
  const body = cadenceTypeBody(typeId);
  const rows = cadenceOptionRows(typeId, Number(row?.daily_hour) || 9, cadenceHours(row));
  let waMessageId: string | null = null;
  try {
    waMessageId = await sendList(from, body, CADENCE_LIST_BUTTON, "קצב", rows);
  } catch (err) {
    console.error("cadence options failed", err);
  }
  await supabase.from("whatsapp_messages").insert({
    ...senderStamp(),
    wa_message_id: waMessageId,
    direction: "out",
    wa_phone: from,
    agent_id: agentId,
    msg_type: "interactive",
    body,
    status: waMessageId ? "sent" : null,
  });
}

async function sendCadenceSaved(
  agentId: string,
  from: string,
  typeId: string,
  line: string,
): Promise<void> {
  await replyButtons(from, line, [
    { id: CADENCE_MORE_ID, title: CADENCE_MORE_TITLE },
    { id: CADENCE_DONE_ID, title: CADENCE_DONE_TITLE },
  ], agentId);
  await sendOutbox(from, [{
    kind: "cta",
    body: "אפשר לשנות את זה גם במערכת.",
    label: CADENCE_SAVED_CTA,
    url: absoluteUrl(SITE_BASE, withClick(cadenceFocus(typeId), "lead_cadence")),
  }], agentId);
}

async function handleCadenceTap(agentId: string, from: string, cadenceId: string): Promise<void> {
  const tap = parseCadenceTap(cadenceId);
  if (!tap) return;
  if (tap.kind === "done") {
    await reply(from, "נשמר. אפשר לשנות את זה בכל רגע במערכת.", agentId);
    return;
  }
  if (tap.kind === "types" || tap.kind === "open") {
    const { row, error } = await applyCadence(agentId, tap.kind === "open" ? tap.type : null, "open", null);
    if (error || !row?.enabled) {
      await sendCadenceDisabled(agentId, from);
      return;
    }
    await sendCadenceTypeList(agentId, from, row, tap.kind === "open" ? tap.type : null);
    return;
  }
  const typeId = tap.type;
  if (!typeId) {
    const { row, error } = await applyCadence(agentId, null, "open", null);
    if (error || !row?.enabled) {
      await sendCadenceDisabled(agentId, from);
      return;
    }
    await sendCadenceTypeList(agentId, from, row, null);
    return;
  }
  if (tap.kind === "back") {
    const { row, error } = await applyCadence(agentId, typeId, "back", null);
    if (error || !row?.enabled) {
      await sendCadenceDisabled(agentId, from);
      return;
    }
    if (cadenceGroup(typeId)?.mode === "locked") {
      await sendCadenceSaved(agentId, from, typeId, meetingsInfo());
      return;
    }
    await sendCadenceOptions(agentId, from, typeId, row);
    return;
  }
  if (tap.kind === "type") {
    const { row, error } = await applyCadence(agentId, typeId, "open", null);
    if (error || !row?.enabled) {
      await sendCadenceDisabled(agentId, from);
      return;
    }
    if (cadenceGroup(typeId)?.mode === "locked") {
      await sendCadenceSaved(agentId, from, typeId, meetingsInfo());
      return;
    }
    await sendCadenceOptions(agentId, from, typeId, row);
    return;
  }
  const choice: CadenceChoice = tap.kind === "confirm" ? "off" : tap.choice;
  const event = tap.kind === "choice" && choice === "off" && cadenceGroup(typeId)?.confirmOff
    ? "ask"
    : "choose";
  const { row, error } = await applyCadence(agentId, typeId, event, choice);
  if (error || !row?.enabled) {
    await sendCadenceDisabled(agentId, from);
    return;
  }
  if (row.needs_confirm) {
    await replyButtons(from, offWarn(typeId), [
      { id: `ncad:yes:${typeId}`, title: CADENCE_OFF_CONFIRM_TITLE },
      { id: `ncad:back:${typeId}`, title: CADENCE_BACK_TITLE },
    ], agentId);
    return;
  }
  if (row.expired) {
    await reply(from, "האישור פג, ולא נשמר דבר.", agentId);
    await sendCadenceOptions(agentId, from, typeId, row);
    return;
  }
  const line = choice === "off"
    ? offAfterText(typeId)
    : typeConfirmLine(typeId, choice, row.changed === true, Number(row.daily_hour) || 9, cadenceHours(row));
  await sendCadenceSaved(agentId, from, typeId, line);
}

async function cadenceButtonOn(): Promise<boolean> {
  const { data, error } = await supabase.from("app_config")
    .select("value")
    .eq("key", "notif_cadence_button_enabled")
    .maybeSingle();
  if (error || !data) return false;
  return ["1", "true", "on", "yes"].includes(String(data.value || "").trim().toLowerCase());
}

async function handleOpenDemandClaim(agentId: string, from: string, rawId: string): Promise<void> {
  if (!(await cadenceButtonOn())) {
    await reply(from, "הכפתור הזה לא פעיל.", agentId);
    return;
  }
  const { data: member } = await supabase.from("agency_members")
    .select("tier")
    .eq("id", agentId)
    .maybeSingle();
  if (!TIER_ALLOWED.has(String(member?.tier ?? ""))) {
    await reply(from, "מסלול חינם לא מחובר לגבריאלה, ואין גישה לביקוש הפתוח.", agentId);
    return;
  }
  const id = rawId.slice("odc:".length);
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    await reply(from, "הכפתור הזה כבר לא בתוקף.", agentId);
    return;
  }
  const { data, error } = await supabase.rpc("open_demand_claim_for_agent", {
    p_agent: agentId,
    p_id: id,
  });
  if (error) {
    await reply(from, "לא הצלחתי לשמור את הפנייה. אפשר לנסות מהלשונית ביקוש פתוח.", agentId);
    return;
  }
  const result = (data || {}) as {
    success?: boolean;
    error?: string;
    post_url?: string;
    source_post_url?: string;
    lead_id?: string;
  };
  const post = directPostUrl(result.source_post_url) || directPostUrl(result.post_url);
  if (result.success && post) {
    await sendOutbox(from, [{
      kind: "cta",
      body: "הביקוש שמור אליך. אפשר להגיב רק בפוסט, לא ב-SMS ולא בוואטסאפ.",
      label: "לפוסט",
      url: post,
    }], agentId);
    return;
  }
  if (result.success && /^[0-9a-f-]{36}$/i.test(result.lead_id || "")) {
    await sendOutbox(from, [{
      kind: "cta",
      body: "הביקוש שמור אליך. פרטי הקשר בכרטיס הליד.",
      label: "לליד",
      url: absoluteUrl(SITE_BASE, withClick(`/crm?goto=accLeads&lead=${result.lead_id}`, "open_demand")),
    }], agentId);
    return;
  }
  if (result.success) {
    await reply(from, "הביקוש שמור אליך. אין כאן פרטי קשר.", agentId);
    return;
  }
  const text = result.error === "claimed"
    ? "סוכן/ת אחר/ת כבר פנה/תה לביקוש הזה."
    : result.error === "daily_cap"
    ? "הגעת לתקרה היומית. מחר אפשר שוב."
    : "הביקוש כבר לא פתוח.";
  await reply(from, text, agentId);
}

async function handleMessage(msg: Record<string, any>): Promise<void> {
  const arrivedAt = Date.now();
  const from: string = msg.from;
  if (!from || !msg.id) return;

  if (!(await logInbound(msg))) return; // משלוח חוזר של Meta — כבר טופל
  // אימוג'י על הודעה. בלי תשובה, בלי "מקלידה", ובלי מודל - אחרת גבריאלה
  // עונה "אני יודעת לקבל טקסט, תמונות..." על תגובה.
  if (isReactionMessage(msg)) return;
  markReadAndTyping(msg.id);

  // שאלה תפעולית (ops_q). לפני זיהוי הסוכן/ת, הבוט הציבורי והמודל.
  // גם מזהה שמתחיל בקידומת ואינו מתפרש אינו הופך לטקסט שהמודל קורא,
  // ואינו כותב נתון מלבד שורת היומן.
  const opsTap = inboundOpsButton(msg);
  if (opsTap) {
    const agentId = await recordOpsTap(opsTapDb(), from, opsTap, new Date());
    await reply(from, OPS_TAP_REPLY, agentId);
    return;
  }

  // --- תשובה של לקוח/ה לתזכורת על פגישה (אישור / ביטול / מועד אחר),
  //     או משוב אחרי סיור (אהבתי / מתלבט/ת / לא בשבילי) ---
  // לפני זיהוי הסוכן/ת ולפני הבוט הציבורי: השולח/ת הוא/היא לקוח/ה של
  // סוכן/ת, וה-payload ‏(`mtg:<c|x|r>:<token>`) הוא כל מה שצריך. בתבנית הוא
  // מגיע ב-button.payload, ובהודעת כפתורים רגילה ב-button_reply.id.
  // ‏docs/meeting-client-followup.md
  const meetingBtn = parseMeetingPayload(
    msg.type === "button" ? msg.button?.payload
      : msg.type === "interactive" ? msg.interactive?.button_reply?.id
      : null,
  );
  if (meetingBtn) {
    if (meetingBtn.type === "response") {
      const res = await respondToMeeting(supabase, meetingBtn.token, meetingBtn.response);
      const phone = res.agentPhone || "";
      const wa = phone
        ? `${res.reply}\nhttps://wa.me/${phone}`
        : res.reply;
      await reply(from, wa, null, { contactName: res.agentName, customer: true });
    } else {
      const res = await feedbackToMeeting(supabase, meetingBtn.token, meetingBtn.feedback);
      await reply(from, res.reply, null, { customer: true });
    }
    return;
  }

  // --- בעלים או מתווך/ת עונה לבקשת תיאום ביקור (מאשר/ת / לדחות / מועד אחר) ---
  // מאותה סיבה ובאותו מקום: הבעלים אינו/ה סוכן/ת, ומתווך/ת בשת"פ הוא/היא
  // סוכן/ת שהלחיצה שלו/ה אסור שתגיע לגבריאלה כאילו נכתבה ביד.
  // ‏docs/showing-coordination.md
  const coordBtn = parseCoordPayload(
    msg.type === "button" ? msg.button?.payload
      : msg.type === "interactive" ? msg.interactive?.button_reply?.id
      : null,
  );
  if (coordBtn) {
    const coord = await respondToCoord(supabase, coordBtn.token, coordBtn.answer);
    const coordWa = coord.agentPhone
      ? `${coord.text}\nhttps://wa.me/${coord.agentPhone}`
      : coord.text;
    await reply(from, coordWa, null, {
      contactName: coord.agentName,
      // בעלים מקבלים נוסח ללקוח/ה. מתווך/ת בשת"פ נשאר/ת על נוסח לסוכן/ת.
      ...(coord.customer ? { customer: true } : {}),
    });
    return;
  }

  // --- אימות חותם/ת על הסכם ("אימות חתימה 482193") ---
  // לפני זיהוי הסוכן/ת: השולח/ת הוא/היא לקוח/ה, ובלי זה היה/הייתה מקבל/ת
  // "איני מזהה את מספר הטלפון שלך". ‏_shared/agreement-wa-verify.ts.
  if (msg.type === "text") {
    const verifyReply = await handleWaSignVerify(supabase, from, String(msg.text?.body || ""));
    if (verifyReply) {
      await reply(from, verifyReply, null, { customer: true });
      return;
    }
  }

  // --- אימות ליד "שאלה לעו"ד" ("אימות שאלה 482193") ---
  // גם הוא לפני זיהוי הסוכן/ת, מאותה סיבה: הפונה אינו/ה סוכן/ת. הבדיקה (הקוד, התוקף והמספר שממנו נשלחה
  // ההודעה) במסד, ב-lawyer_lead_wa_verify. ‏_shared/lawyer-lead-wa.ts, ‏docs/lawyer-leads.md.
  if (msg.type === "text") {
    const lawyerReply = await handleLawyerLeadVerify(supabase, from, String(msg.text?.body || ""));
    if (lawyerReply) {
      await reply(from, lawyerReply, null, { customer: true });
      return;
    }
  }

  // --- מוזמן/ת מאשר/ת הצטרפות מהנייד ("אישור הצטרפות 482193", והכפתור) ---
  // לפני זיהוי הסוכן/ת: הכרטיס עוד ממתין, וההודעה אסור שתגיע לגבריאלה.
  // ‏claim-phone.ts, ‏docs/agent-invitations.md.
  const claimNonce = msg.type === "text" ? claimPhoneNonce(String(msg.text?.body || "")) : null;
  if (claimNonce) {
    const r = await claimPhoneMessage(supabase, claimNonce, from);
    if (r.buttons) await replyButtons(from, r.text, r.buttons, null);
    else await reply(from, r.text, null);
    return;
  }
  const claimTap = parseClaimButton(msg.type === "interactive" ? msg.interactive?.button_reply?.id : null);
  if (claimTap) {
    await reply(from, await claimPhoneAnswer(supabase, claimTap, from), null);
    return;
  }

  // --- כניסה ל-CRM עם הנייד ("כניסה ל-CRM 482193", והכפתור) ---
  // לפני זיהוי הסוכן/ת: מוזמן/ת עוד אינו/ה סוכן/ת מזוהה, וההודעה אסור שתגיע
  // לגבריאלה כבקשה. מי רשאי/ת, התוקף ומגבלת הקצב - במסד (‏phone_signin_verify,
  // ‏phone_signin_answer). ‏_shared/phone-signin.ts, ‏docs/phone-login-proposal.md.
  const signinCode = msg.type === "text" ? phoneSigninCode(String(msg.text?.body || "")) : null;
  if (signinCode) {
    const { data, error } = await supabase.rpc("phone_signin_verify", { p_code: signinCode, p_from: from });
    if (error) console.error("phone signin verify failed", error.message);
    const r = phoneSigninVerifyReply(error ? null : data, signinCode);
    if (r.buttons) await replyButtons(from, r.text, r.buttons, null);
    else await reply(from, r.text, null);
    return;
  }
  const signinTap = parsePhoneSigninButton(msg.type === "interactive" ? msg.interactive?.button_reply?.id : null);
  if (signinTap) {
    const { data, error } = await supabase.rpc("phone_signin_answer", {
      p_code: signinTap.code, p_from: from, p_yes: signinTap.yes,
    });
    if (error) console.error("phone signin answer failed", error.message);
    await reply(from, phoneSigninAnswerReply(error ? null : data), null);
    return;
  }

  // --- הפעלת כניסה עם וואטסאפ ("הפעלת כניסה בוואטסאפ 482193") ---
  // הקוד נוצר ב-CRM בתוך session של בעל/ת החשבון; כאן רק הנייד ששלח.
  // ‏phone_signin_enable_verify, ‏docs/phone-login-proposal.md.
  const enableCode = msg.type === "text" ? phoneSigninEnableCode(String(msg.text?.body || "")) : null;
  if (enableCode) {
    const { data, error } = await supabase.rpc("phone_signin_enable_verify", { p_code: enableCode, p_from: from });
    if (error) console.error("phone signin enable verify failed", error.message);
    await reply(from, phoneSigninEnableReply(error ? null : data), null);
    return;
  }

  // --- אימות כניסה ל-CRM ("אימות כניסה 482193") ---
  // לפני זיהוי הסוכן/ת, כדי שההודעה לא תגיע לגבריאלה כבקשה. כל הבדיקה
  // (הקוד, התוקף, והנייד שבכרטיס מול from) במסד, ב-wa_login_verify.
  // ‏docs/mfa.md.
  if (msg.type === "text") {
    const loginText = String(msg.text?.body || "");
    let code = /אימות\s*כניסה[\s‎‏:#-]*(\d{6})/.exec(loginText)?.[1] ?? null;
    // בשתי הודעות, בכל סדר (login-welcome.ts). קוד לבד אינו מאשר: המילים חייבות להיאמר
    if (!code && isLoginPhraseOnly(loginText)) {
      code = await waitingLoginCode(from, bareLoginCodes(await recentLoginTexts(from)));
      if (!code) {
        await reply(from, LOGIN_NEEDS_CODE, null);
        return;
      }
    }
    const bare = await waitingLoginCode(from, bareLoginCodes([loginText]));
    if (bare) {
      if (!(await recentLoginTexts(from)).some(isLoginPhraseOnly)) {
        await reply(from, LOGIN_NEEDS_PHRASE, null);
        return;
      }
      code = bare;
    }
    if (code) {
      const { data, error } = await supabase.rpc("wa_login_verify", { p_nonce: code, p_from: from });
      if (error) console.error("wa login verify failed", error.message);
      // אימות כניסה הוא לסוכן/ת. נוסח הנפילה נשאר "פרטים ב-CRM".
      await reply(from, error ? "לא הצלחנו לאמת כרגע. נסו לשלוח שוב בעוד דקה." : String(data), null);
      // רק במספר של הסוכנים: "אפשר לעבוד איתי מכאן" מהמספר הציבורי היה שולח
      // את התמונות לבוט הציבורי.
      if (!error && !isPublicNumber(msg._phone_number_id)) await maybeWelcomeAfterLogin(from, code);
      return;
    }
  }

  // --- המספר שההודעה הגיעה אליו (10.11.2026) ---
  // המספר הציבורי של גבריאלה: הבוט הציבורי לכולם, גם לסוכן/ת שכותב/ת אליו
  // (למשל כדי לראות מה הלקוחות רואים). אין חיפוש ב-agency_members ולא
  // ב-csm_staff: השדה שמטא שולחת הוא ההחלטה, לא היעדר שורה.
  const onPublicNumber = isPublicNumber(msg._phone_number_id);
  // ההקשר של השולח (withSender) אמור להיות כאן. אם אבד - כל תשובה בתור הזה
  // תצא מהמספר של הסוכנים, בשקט. שורה ביומן היא ההבדל בין תקלה שרואים
  // לתקלה שמגלים מתלונה.
  if (onPublicNumber && currentSenderId() !== String(msg._phone_number_id)) {
    console.error("sender context lost: message to the public number but replies will leave from", currentSenderId());
  }

  // --- זיהוי הסוכן/ת לפי מספר הטלפון ---
  // phone_e164 היא עמודה מחושבת שמנרמלת את agency_members.phone לאותו פורמט
  // ש-Meta שולחת ב-from, כך שההשוואה היא שוויון פשוט ומאונדקס.
  const { data: agent } = onPublicNumber
    ? { data: null }
    : await supabase
      .from("agency_members")
      .select("id, agency_id, display_name, tier, active, billing_status, gender")
      .eq("phone_e164", from)
      .maybeSingle();

  if (!agent) {
    // --- צוות ההטמעה (csm_staff): לא סוכן/ת ולא גולש/ת. תור נפרד עם כלי
    // ההטמעה בלבד (csm-chat.ts, ‏docs/csm-adoption.md). אחרי הסוכנים, ולכן
    // csm_staff_save דוחה טלפון של סוכן/ת. רק במספר של הסוכנים.
    const { data: staff } = onPublicNumber
      ? { data: null }
      : await supabase.from("csm_staff")
        .select("id, user_id, display_name").eq("phone_e164", from).eq("active", true).maybeSingle();
    if (staff) {
      await handleCsmMessage({
        supabase, msg, staff, openaiKey, downloadMedia,
        reply: (text: string) => reply(from, text, null),
      });
      return;
    }
    // מספר שקיבל 131050 וכותב לנו בעצמו שוב מקבל הודעות יזומות (whatsapp_optouts). "הסר"
    // עצמה אינה משחררת, כדי שמי שחסום ומבקש להסיר לא ייפתח ויעצר בבת אחת.
    if (!(msg.type === "text" && isMeetingOptOutText(msg.text?.body))) {
      const { error: clearErr } = await supabase.rpc("whatsapp_optout_clear", { p_phone: from });
      if (clearErr) console.error("optout clear failed", clearErr.message);
    }
    // "הסר" / "לא רלוונטי" מלקוח/ה או ליד שקיבל/ה פולואפ פגישה: עוצרים את ההודעות
    // הממתינות ומעדכנים את הסוכן/ת. רק למי שאינו סוכן/ת (הענף הזה), ורק כשיש
    // פגישה שנשלחה אליה הודעה; אחרת ההודעה ממשיכה לבוט כרגיל.
    if (msg.type === "text" && isMeetingOptOutText(msg.text?.body)) {
      const stopped = await stopMeetingFollowups(
        supabase, from, (text: string) => reply(from, text, null, { customer: true }));
      if (stopped) return;
    }
    if (!publicBotEnabled) {
      await reply(from, UNKNOWN_SENDER_MSG, null, { customer: true });
      return;
    }
    await handlePublicMessage(msg);
    return;
  }
  const waBlock = whatsappAgentBlock({
    active: agent.active === true,
    tier: agent.tier == null ? null : String(agent.tier),
    billing_status: agent.billing_status == null ? null : String(agent.billing_status),
  });
  if (waBlock === "inactive") {
    await reply(from, INACTIVE_AGENT_MSG, agent.id);
    return;
  }
  const buttonId = msg.type === "button"
    ? String(msg.button?.payload || "")
    : msg.type === "interactive"
    ? String(msg.interactive?.button_reply?.id || msg.interactive?.list_reply?.id || "")
    : "";
  const cadenceId = cadenceIdFromMessage(msg);
  // "הפסק" / "הפסקה", או כפתור תשובה מהירה באותו טקסט. לפני המודל ולפני
  // גייט המסלול: תבנית UTILITY אינה נושאת כפתור כיבוי, והמילה היא הכיבוי.
  if (isWhatsappStop(msg)) {
    await applyWhatsappStop(agent.id, from);
    return;
  }
  // הגייטינג נעשה כאן, לפני שההודעה מומרת לקלט ל-LLM: הבדיקה חייבת לקדום
  // לכל דבר שעולה כסף (Whisper, Claude, אחסון תמונה) ולכל דבר שכותב למסד.
  // TIER_ALLOWED הוא השם ש-check_tier_gates מחפש, ואותו Set ב-whatsappAgentBlock.
  if (!TIER_ALLOWED.has(String(agent.tier ?? ""))) {
    await replyCta(from, TIER_REQUIRED_MSG, PRICING_BUTTON, `${SITE_BASE}/pricing`, agent.id, WA_NO_BUTTON);
    return;
  }
  if (waBlock === "billing_inactive") {
    await replyCta(from, BILLING_INACTIVE_MSG, PRICING_BUTTON, `${SITE_BASE}/pricing`, agent.id, WA_NO_BUTTON);
    return;
  }
  if (buttonId.startsWith("odc:")) {
    await handleOpenDemandClaim(agent.id, from, buttonId);
    return;
  }
  if (cadenceId) {
    await handleCadenceTap(agent.id, from, cadenceId);
    return;
  }
  // שימוש הוגן: ב-PROFESSIONAL שתי תקרות חודשיות (9.11.2026), וב-Elite תקרה יומית
  // אחת נגד שימוש לרעה (29.12.2026). הערכים ב-pricing_config (gabriela_fair_use_*) והם
  // **פנימיים** - דף המסלולים אומר "שימוש הוגן" בלי מספר, וגם ההודעות אינן נוקבות בהם.
  // ‏**נספר** רק טקסט וקול שהסוכן/ת יזם/ה (FAIR_USE_COUNTED_TYPES, וכיתוב על
  // תמונה), לא לחיצות ולא תמונות. ‏**נעצר** (fairUseBlocks ב-inbound-kind.ts):
  // מעל הרכה - רק פתיחה של שיחה חדשה, וכפתור עובר תמיד, כדי ששום פעולה לא
  // תיקטע; מעל הקשיחה - הכול, חוץ מכפתור בתוך שיחה פעילה. לפני כל דבר שעולה כסף. ההודעה הנוכחית נרשמה ביומן בלי
  // agent_id (הוא נחתם רק למטה), ולכן המונה הוא ההודעות **שלפניה**.
  // ‏docs/whatsapp-setup.md, "שימוש הוגן".
  const fairUse = await fairUseLevel(agent.id, String(agent.tier));
  // השיחה הפעילה נבדקת בכל הודעה מעל הרכה (שאילתה אחת), וההכרעה כולה ב-fairUseBlocks.
  const active = fairUse === "ok" ? false : await fairUseInProgress(agent.id);
  if (fairUseBlocks(fairUse, isButtonReply(msg), active)) {
    await fairUseAnnounce(agent, from);
    return;
  }

  // שם המשרד נטען בשאילתה נפרדת ולא ב-embed‏ (agencies(name)): PostgREST מחזיר
  // ‏PGRST201 (HTTP 300) על embed מ-agency_members ל-agencies, ומפיל את **כל**
  // השאילתה — מה שהיה מפיל כאן את זיהוי הסוכן/ת לגמרי. ההסבר המלא (ומי הטבלה
  // שיוצרת את הדו-משמעות) ב-`_shared/agency-lookup.ts`.
  const agentRow = {
    ...agent,
    agencies: (await loadAgency(supabase, agent.agency_id, "name")) as
      | { name?: string }
      | null,
  };

  await supabase.from("whatsapp_messages")
    .update({ agent_id: agent.id })
    .eq("wa_message_id", msg.id);

  const conv = await loadConversation(agent.id, from);

  // --- המרת ההודעה לקלט טקסטואלי/ויזואלי ל-LLM ---
  let userText = "";
  let newImageUrl: string | null = null;
  // הורדה ותמלול של הקלטה, למדידת זמני התור (turn-timing.ts)
  let transcribeMs: number | null = null;
  let voiceKind = false;
  // הודעה קולית שהסוכן/ת הקליט/ה בעצמו/ה (לא מועברת): גבריאלה עשויה לענות בקול (voice-reply.ts)
  let ownVoiceNote = false;

  switch (msg.type) {
    case "text": {
      const typed = String(msg.text?.body || "").trim();
      if (typed === RESTORE_COMMAND && !forwardedPrefix(msg)) {
        await restoreLessNotifs(from, agent.id, null);
        return;
      }
      // הכפתור מהשיחה הקולית (cma-send.ts): ההודעה פתחה את החלון, והדוח יוצא בלי מודל
      const reportKey = forwardedPrefix(msg) ? null : cmaRequestId(typed);
      if (reportKey) {
        const row = await cmaRow(supabase, agent.id, reportKey);
        const sent = !!row && await sendCmaReport(supabase, agent.id, from, row);
        if (!sent) await reply(from, row ? "לא הצלחתי לשלוח את הדוח עכשיו. אפשר ללחוץ על הכפתור שוב בעוד רגע." : "הדוח הזה כבר לא קיים. אפשר לבקש ממני דוח חדש, עם הכתובת.", agent.id);
        conv.history = [...conv.history, { role: "user", content: typed }, { role: "assistant", content: sent ? `שלחתי את דוח ה-CMA: ${cmaRowPlace(row!)}.` : "הדוח לא נשלח." }];
        await saveConversation(agent.id, from, conv);
        return;
      }
      if (typed && !forwardedPrefix(msg)) {
        const deal = await continueImportDeal(
          supabase, { id: agent.id, agency_id: agent.agency_id },
          { type: "reply", text: typed }, importGeocode(),
        );
        if (deal) {
          await sendImportDeal(from, agent.id, conv, deal);
          return;
        }
      }
      const body = String(msg.text?.body || "");
      userText = inbound(body, msg, agent.id) + (await catalogLinksToText(body, agent.id, from));
      break;
    }

    // נקודה על המפה (Pin): מתורגמת כאן, לפני הרצף, לגוש/חלקה, כתובת קרובה ועיר
    // (‏location-point.ts). הבלוק בטקסט התור הוא גם מה שההודעה הבאה ("תני
    // עסקאות") רואה בהיסטוריה. כשל בתרגום אינו מפיל את התור: הבלוק אומר
    // לגבריאלה לבקש כתובת, ולא לנחש.
    case "location": {
      const loc = parseWaLocation(msg.location);
      if (!loc) {
        await reply(from, "קיבלתי מיקום, אבל לא הצלחתי לקרוא בו נקודה. אפשר לשלוח כתובת או גוש וחלקה?", agent.id);
        return;
      }
      const resolved = await resolveLocationPoint(supabase, loc);
      console.log("location resolved", agent.id, resolved.status);
      // שם המקום והכתובת נכתבו בידי אחרים (המפה, העסק): נסרקים כמו מועברת, וממצא
      // = תור קריאה בלבד (‏hasForwardedGuard). נסרק הטקסט הגולמי, לא הבלוק שהקוד
      // בונה (שמות כלים בו אינם הזרקה).
      const place = [loc.name, loc.address].filter(Boolean).join("\n");
      userText = forwardedPrefix(msg) + locationBlock(loc, resolved) + thirdPartyGuardLine(place, agent.id);
      break;
    }

    case "contacts":
      userText = await contactsToText(msg.contacts, agent.id);
      if (!userText) {
        await reply(from, "קיבלתי כרטיס איש קשר, אבל לא היו בו שם או טלפון.", agent.id);
        return;
      }
      break;

    case "image": {
      // תמונה של הסכם בלעדיות (המילה בכיתוב): נשמרת בדלי הפרטי ולא כתמונת נכס, כדי שלא תתפרסם
      if (isExclusivityCaption(msg.image?.caption)) {
        try {
          const f = await downloadMedia(msg.image.id);
          const stagedId = await stageExternalFile(supabase, agent, f.bytes, f.mimeType, null);
          if (stagedId) {
            userText = exclusivityStagedLine(String(msg.image.caption || ""), stagedId);
            break;
          }
        } catch (err) {
          console.error("exclusivity image stage failed", err);
        }
        await reply(from, "לא הצלחתי לשמור את המסמך. אפשר לנסות לשלוח אותו שוב?", agent.id);
        return;
      }
      try {
        newImageUrl = await storeImage(msg.image.id, agent.id);
      } catch (err) {
        console.error("image handling failed", err);
      }
      if (!newImageUrl) {
        await reply(from, "לא הצלחתי לשמור את התמונה. אפשר לנסות לשלוח אותה שוב?", agent.id);
        return;
      }
      userText = msg.image?.caption ? inbound(String(msg.image.caption), msg, agent.id) : "";
      break;
    }

    // סרטון: נשמר בדלי property-videos תחת `<agent>/whatsapp/`, והתור מקבל
    // שורת סימון. הצירוף עצמו הוא `attach_video`, ורק לנכס שהסוכן/ת אמר/ה
    // (‏video-intake.ts). עד 1.12.2026 סרטון נענה במשפט קבוע ולא נשמר, והתור
    // שאחריו ענה "לא הגיע אליי סרטון".
    case "video": {
      const stored = await storeInboundVideo(String(msg.video?.id || ""), String(msg.video?.mime_type || ""), agent.id);
      if (!stored.ok) {
        await supabase.from("whatsapp_messages").update({ error: stored.error })
          .eq("wa_message_id", msg.id);
        await reply(from, stored.reply, agent.id);
        return;
      }
      const caption = String(msg.video?.caption || "").trim();
      userText = videoReceivedLine(stored.seconds) + (caption ? "\n" + inbound(caption, msg, agent.id) : "");
      break;
    }

    case "audio":
    case "voice":
    case "document": {
      // הודעה קולית (‏voice: true - הוקלטה בוואטסאפ) היא הוראה של הסוכן/ת,
      // ונכנסת כטקסט כמו תמיד. קובץ שמע (‏AUD-..., הקלטה ממקליט השיחות) או
      // מסמך הם תוכן של אחרים: הם נעטפים בסימון, והתור שקורא אותם רק מציע.
      // ‏media-intake.ts, ‏docs/whatsapp-setup.md "הקלטת שיחה ומסמכים".
      const media = msg.audio || msg.voice || msg.document || {};
      const fileName = String(msg.document?.filename || "").slice(0, 120);
      const caption = String(msg.document?.caption || "").trim();
      const forwarded = !!(msg.context?.forwarded || msg.context?.frequently_forwarded);
      const kind = msg.type === "document" ? docKind(String(media.mime_type || ""), fileName) : "audio";
      // ‏Meta מסמנת הודעה קולית ב-`audio.voice`. בלי השדה - לפי הסוג: הודעה
      // קולית של וואטסאפ היא תמיד ogg/opus, ומקליט שיחות שומר m4a/mp3/aac.
      // טעות לכיוון "הקלטת שיחה" הייתה מורידה כלי כתיבה מכל הוראה קולית.
      const voiceNote = msg.type === "voice" || (msg.type === "audio" && (
        media.voice === true ||
        (media.voice === undefined && /^audio\/(ogg|opus)/.test(String(media.mime_type || "")))
      ));
      if (kind === "audio") {
        // למה תשובה להודעה קולית יצאה בכתב: הסיווג הזה קובע אם התור יכול לדבר
        // (הקלטה או מועברת = טקסט בלבד). בלי תוכן ובלי טלפון.
        console.log("audio in", agent.id, voiceNote ? "voice_note" : "recording",
          `type=${msg.type} voice=${media.voice} mime=${String(media.mime_type || "").split(";")[0]} forwarded=${forwarded}`);
      }

      let file: { bytes: Uint8Array; mimeType: string };
      const mediaStartedAt = Date.now();
      try {
        file = await downloadMedia(media.id);
      } catch (err) {
        console.error("media download failed", err);
        await supabase.from("whatsapp_messages").update({ error: "media_download_failed" })
          .eq("wa_message_id", msg.id);
        await reply(from, "לא הצלחתי להוריד את הקובץ. אפשר לנסות לשלוח אותו שוב?", agent.id);
        return;
      }

      // הסכם בלעדיות שנחתם מחוץ למערכת (PDF או תמונה, המילה בכיתוב): נשמר בדלי הפרטי, ולא נקרא כטקסט
      // לשיחה (יש בו פרטים של הבעלים). הצירוף לנכס הוא external_exclusivity_upload.
      if ((kind === "pdf" || kind === "image") && isExclusivityCaption(caption)) {
        const stagedId = await stageExternalFile(supabase, agent, file.bytes, file.mimeType, fileName || null);
        if (!stagedId) {
          await reply(from, "לא הצלחתי לשמור את המסמך. אפשר לשלוח אותו שוב כ-PDF או כתמונה, עד 7MB?", agent.id);
          return;
        }
        userText = exclusivityStagedLine(caption, stagedId);
        break;
      }

      // תמונה שנשלחה כקובץ ולא כתמונה - אותו טיפול כמו תמונה רגילה.
      if (kind === "image") {
        newImageUrl = await storeImageBytes(file.bytes, file.mimeType, agent.id).catch(() => null);
        if (!newImageUrl) {
          await reply(from, "לא הצלחתי לשמור את התמונה. אפשר לנסות לשלוח אותה שוב?", agent.id);
          return;
        }
        userText = caption ? inbound(caption, msg, agent.id) : "";
        break;
      }

      // "דף מידע תכנוני" של הוועדה: נשמר לחלקה, והתשובה היא רק הכפתור לדף הבדיקה -
      // לא טקסט עם הזכויות (הסקיל planning-page). כל דבר אחר, וכל כשל, ממשיך
      // למסלול הרגיל של מסמכים. ‏planning-sheet-intake.ts.
      if (kind === "pdf") {
        const sheet = await planningSheetIntake({
          supabase, agentId: agent.id, bytes: file.bytes, caption, siteBase: SITE_BASE,
        });
        if (sheet) {
          // התור נסגר כאן, ולכן ההודעה הנכנסת נרשמת כאן (כמו במסלול הרגיל למטה)
          await supabase.from("whatsapp_messages")
            .update({ body: `[מסמך] ${fileName || file.mimeType}` }).eq("wa_message_id", msg.id);
          if (sheet.kind === "cta") {
            await sendOutbox(from, [sheet], agent.id);
          } else {
            await reply(from, sheet.text, agent.id);
          }
          return;
        }
      }

      let result: MediaResult;
      if (kind === "audio") {
        result = await transcribeMedia({
          supabase, openaiKey, agentId: agent.id, bytes: file.bytes, mime: file.mimeType,
          fileName, call: !voiceNote,
        });
        transcribeMs = Date.now() - mediaStartedAt;
        voiceKind = voiceNote;
      } else {
        result = await documentToText(file.bytes, file.mimeType, fileName);
      }
      if (!result.ok) {
        await supabase.from("whatsapp_messages").update({ error: result.error.slice(0, 200) })
          .eq("wa_message_id", msg.id);
        await reply(from, result.reply, agent.id);
        return;
      }

      if (kind === "audio" && voiceNote) {
        // הקלטה מועברת היא לרוב לקוח/ה שמתאר/ת מה מחפש/ת — הסימון הוא מה
        // שמבדיל אותה מהוראה קולית של הסוכן/ת עצמו/ה.
        userText = inbound(result.text, msg, agent.id);
        ownVoiceNote = !forwarded;
      } else if (kind === "audio") {
        userText = wrapRecording(result.text, fileName, forwarded) +
          (caption ? `\nהסוכן/ת כתב/ה עם הקובץ: ${caption}` : "");
      } else {
        userText = wrapDocument(result.text, fileName, caption, forwarded);
        // PDF בלי המילה בלעדיות שנראה כהסכם בלעדיות (ולא הועבר): נשמר, וגבריאלה שואלת אם לרשום אותו.
        // תוכן המסמך לא נכנס לשיחה (פרטי הבעלים), כמו בנתיב עם הכיתוב.
        if (kind === "pdf" && !forwarded && looksLikeExclusivityAgreement(result.text)) {
          const offerId = await stageExternalFile(supabase, agent, file.bytes, file.mimeType, fileName || null);
          if (offerId) userText = exclusivityOfferLine(offerId) + (caption ? `\nהסוכן/ת כתב/ה עם הקובץ: ${caption.slice(0, 300)}` : "");
        }
        // קובץ נכסים (Excel/CSV, כולל יד2): עותק לקליטה וסיכום יבש באותה ליבה
        // של האשף ב-CRM. אחרי "כן" הקובץ כבר אינו בשיחה (ההיסטוריה שומרת ממנו
        // 2,500 תווים), ולכן הקליטה עצמה רצה מהעותק (property-import.ts).
        if (kind === "sheet" || (kind === "text" && /\.(csv|tsv)$/i.test(fileName))) {
          // קובץ נכסים קודם; אחרת - רשימת אנשים עם טלפון (לידים, lead-import.ts)
          const importBlock = (await prepareImportJob(supabase, agent, file.bytes, fileName)) ||
            (await prepareLeadImportJob(supabase, agent, file.bytes, fileName));
          if (importBlock) userText += "\n\n" + importBlock;
        }
      }
      // ביומן: התמלול (כמו בהודעה קולית), ומסמך - רק שמו. תוכן המסמך אינו
      // נשמר בשום מקום מעבר לתור.
      await supabase.from("whatsapp_messages")
        .update({ body: kind === "audio" ? result.text.slice(0, 20000) : `[מסמך] ${fileName || file.mimeType}` })
        .eq("wa_message_id", msg.id);
      break;
    }

    case "interactive": {
      const buttonId = String(msg.interactive?.button_reply?.id || msg.interactive?.list_reply?.id || "");
      const dealBtn = parseDealButtonId(buttonId);
      if (dealBtn) {
        const deal = await continueImportDeal(
          supabase, { id: agent.id, agency_id: agent.agency_id },
          dealBtn.key === "row"
            ? { type: "per_row", jobId: dealBtn.jobId }
            : { type: "all", deal: dealBtn.key, jobId: dealBtn.jobId },
          importGeocode(),
        );
        if (deal) await sendImportDeal(from, agent.id, conv, deal);
        return;
      }
      const navPath = parseNavId(buttonId);
      if (navPath) {
        await sendOutbox(from, [{
          kind: "cta",
          body: "נפתח כאן:",
          label: ctaLabel(navPath),
          url: absoluteUrl(SITE_BASE, navPath),
        }], agent.id);
        return;
      }
      // שורת פוסט בפייסבוק מרשימת ההתאמות. הבחירה אינה "אני פונה": היא שולחת
      // כפתור, והלחיצה עליו (דף /demand, ושם POST) היא התפיסה.
      const demandToken = demandTokenFromRowId(buttonId);
      if (demandToken) {
        const button = demandButton(demandToken, SITE_BASE);
        if (button) {
          await sendOutbox(from, [{ kind: "cta", body: button.body, label: button.label, url: button.url }], agent.id);
        } else {
          await reply(from, "לא הצלחתי להכין את הקישור לפוסט. אפשר לפתוח אותו מהביקוש הפתוח ב-CRM.", agent.id);
        }
        return;
      }
      const boardUrl = boardUrlFromRowId(buttonId);
      if (boardUrl) {
        await sendOutbox(from, [{
          kind: "cta",
          body: "המודעה בלוח:",
          label: boardButtonLabelForUrl(boardUrl) || "למודעה",
          url: boardUrl,
        }], agent.id);
        return;
      }
      const moreType = parseMoreButton(buttonId);
      if (moreType) {
        await restoreLessNotifs(from, agent.id, moreType);
        return;
      }
      const lessType = parseLessButton(buttonId);
      if (lessType) {
        if (isLessKeptType(lessType)) {
          await reply(
            from,
            `${topicLabel(lessType)} נשארות כרגיל. ליד חדש, ליד שלא שובץ, סיור, תזכורת מהיומן והתראות אבטחה, תקציב ומערכת לא מופחתים.`,
            agent.id,
          );
          return;
        }
        const until = new Date(Date.now() + LESS_HOLD_DAYS * 86400000).toISOString();
        const { error: lessErr } = await supabase.from("agent_notif_less").upsert(
          { agent_id: agent.id, notif_type: lessType, expires_at: until },
          { onConflict: "agent_id,notif_type" },
        );
        if (lessErr) {
          console.error("notif less save failed", lessErr.message);
          await reply(from, "לא הצלחתי לשמור את זה. אפשר לנסות שוב אחרי עדכון המערכת.", agent.id);
          return;
        }
        const lessBody =
          `מעכשיו אשלח פחות התראות בנושא ${topicLabel(lessType)}. ` +
          `הן יוצאות רק בחלון הבוקר, הצהריים או אחר הצהריים, פעם בחלון, ל-${LESS_HOLD_DAYS} יום. ` +
          `ליד חדש, ליד שלא שובץ, סיור, תזכורת מהיומן והתראות אבטחה, תקציב ומערכת ממשיכים כרגיל. ` +
          `להחזרה: הכפתור, "${RESTORE_COMMAND}", או המסך התראות והודעות.`;
        await replyButtons(from, lessBody, [{ id: `nmore:${lessType}`, title: RESTORE_TITLE }], agent.id);
        return;
      }
      // ‏"👍 רלוונטי" / "👎 לא רלוונטי" / "✅ סימון התאמות" על ריכוז ההתאמות
      // (match-feedback.ts). המזהה נושא את ההתאמה, והתשובה קבועה ובלי מודל.
      const matchFb = await matchFeedbackReply(supabase, agent.id, buttonId);
      if (matchFb) {
        if (matchFb.text) {
          await reply(from, matchFb.text, agent.id);
          rememberListingAction(conv, matchFb.text);
          await saveConversation(agent.id, from, conv);
        }
        if (matchFb.outbox?.length) await sendOutbox(from, matchFb.outbox, agent.id);
        return;
      }
      // ‏"לנכס הקודם" / "נכס חדש" אחרי אלבום שפתח את השיחה (flushImageBatch)
      if (await photoButtonReply(agent.id, from, conv, String(msg.interactive?.button_reply?.id || msg.interactive?.list_reply?.id || ""))) {
        return;
      }
      const listingAct = await listingActionReply(supabase, agentRow as unknown as AgentRow, buttonId);
      if (listingAct) {
        if (listingAct.text) await reply(from, listingAct.text, agent.id);
        if (listingAct.outbox?.length) await sendOutbox(from, listingAct.outbox, agent.id);
        rememberListingAction(conv, listingAct.text || "הפעולה מהכפתור בוצעה.");
        await saveConversation(agent.id, from, conv);
        return;
      }
      // ‏"תצוגה מקדימה" / "נוסח להעתקה" אחרי פתיחת מיניסייט (agent.ts): המזהה
      // נושא את המיניסייט, והתשובה קבועה ובלי מודל.
      const sc = await showcaseButtonReply(
        supabase, agent.id, String(msg.interactive?.button_reply?.id || ""));
      if (sc) {
        if (sc.text) await reply(from, sc.text, agent.id, { keepUrls: true });
        if (sc.outbox?.length) await sendOutbox(from, sc.outbox, agent.id);
        return;
      }
      // ‏"לשלוח בקשות תיאום לבעלים ולמתווכים?" (showing-coord.ts): המזהה נושא
      // את בקשת הסיור, והתשובה קבועה ובלי מודל.
      const coordReply = await coordOfferButtonReply(
        supabase, agent.id, String(msg.interactive?.button_reply?.id || ""));
      if (coordReply) {
        await reply(from, coordReply, agent.id);
        return;
      }
      // "להודיע על הביטול" אחרי cancel_showing (showing-actions.ts).
      const cancelNote = await showingCancelNotifyReply(
        supabase, agent.id, String(msg.interactive?.button_reply?.id || ""));
      if (cancelNote) {
        await reply(from, cancelNote, agent.id);
        return;
      }
      // "לא יודע" על החברה היזמית. המזהה נושא את השאלה, והתשובה קבועה בלי מודל.
      const developerPrompt = parseDeveloperUnknownButton(buttonId);
      if (developerPrompt) {
        await reply(from, await answerBuildingDeveloperUnknown(supabase, agent.id, developerPrompt), agent.id);
        return;
      }
      // כפתור של הצעת שת"פ/סרטון (property-offers.ts): המזהה נושא את הנכס,
      // והכותרת לבדה ("כן, לפתוח לשת״פ") אינה אומרת על איזה נכס עונים.
      const offer = await offerButtonReply(
        supabase, agent.id, String(msg.interactive?.button_reply?.id || ""));
      if (offer?.reply) {
        await reply(from, offer.reply, agent.id);
        return;
      }
      if (offer?.text) {
        userText = offer.text;
        if (offer.propertyId) conv.last_property_id = offer.propertyId;
        break;
      }
      // כפתור ops_q נענה למעלה, לפני הסוכן/ת והמודל. מה שמגיע לכאן
      // הוא כפתור שהכותרת שלו היא הטקסט שהמודל קורא.
      userText = msg.interactive?.button_reply?.title ||
        msg.interactive?.list_reply?.title || "";
      break;
    }

    case "button":
      // כפתור ops_q (גם בתבנית) נענה למעלה. כאן נשארת כותרת שהמודל קורא.
      userText = msg.button?.text || "";
      break;

    // ‏Meta שולחת הודעה מסוג unsupported לפני כל אלבום (24 מתוך 24 ב-30 יום,
    // כולן תוך 10 שניות מתמונה). התשובה "אני יודע לקבל טקסט, תמונות..." הגיעה
    // בדיוק כשהסוכן/ת שלח/ה תמונות - נשמעה כמו סירוב, והוסיפה הודעה לספירה
    // של הגבלת הקצב (131056). ההודעה כבר רשומה ב-whatsapp_messages.
    case "unsupported":
      return;

    default:
      await reply(
        from,
        "אני יודעת לקבל טקסט, תמונות, הודעות קוליות, סרטון לנכס, הקלטות שיחה, מסמכים (PDF, ‏Word, ‏Excel), אנשי קשר ומיקום.",
        agent.id,
      );
      return;
  }

  // ‏**רצף = כמה בקשות מקבילות.** אלבום מגיע כתמונה להודעה, ומודעה מועברת
  // כתיאור, תמונות ו"מחיר X תפרסם" בהודעות נפרדות. כל הודעה מוסיפה את עצמה
  // לרצף וממתינה; בסוף החלון רק האחרונה (זו שהמספר שלה עדיין האחרון) מריצה
  // תור אחד על כל מה שנאסף. בלי זה כל טקסט הריץ תור משלו, והתשובות סתרו זו
  // את זו (22.9: "רק חסר מחיר" ו"חסר לי סוג הנכס" באותה שנייה).
  // ‏docs/whatsapp-setup.md, מיגרציות 20270115095000 ו-20270115099000.
  //
  // מעבר לחלון, שני POST-ים עדיין רצים יחד (inBackground). הנעילה לפי
  // סוכן/ת היא מה שמונע מהשני לטעון היסטוריה ישנה ולדרוס את הראשון.
  // מי שלא תפס/ה חוזר/ת בלי take. המחזיק/ה מרוקן/ת את מה שנשאר.
  const replyLead = await loadReplyPrefix(supabase, agent.id, msg);
  if (replyLead) userText = replyLead + userText;
  // הסימון בתחילת הטקסט, אחרי כל תוספת: playQueuedTurn מוריד אותו לפני המודל
  if (ownVoiceNote) userText = markVoiceNote(userText);

  const played = {
    agent: agentRow as unknown as AgentRow,
    from,
    conv,
    msgId: msg.id ? String(msg.id) : null,
  };
  const runQueued = (ctx?: { pass: number; signal?: AbortSignal; followUp?: boolean }) =>
    playQueuedTurn({
      ...played,
      // followUp הוא רק ריקון מ-waitUntil. רצף שחיכה לנעילה עדיין שואל.
      flushImages: (ctx?.pass ?? 0) === 0 && ctx?.followUp !== true,
      signal: ctx?.signal,
    });
  const kick = () => kickPendingDrain(agent.id, 8);

  setTurnClock(agent.id, { arrivedAt, transcribeMs, kind: kindOfMessage(msg.type, voiceKind) });
  const { data: mySeq, error: burstErr } = await supabase.rpc("whatsapp_burst_add", {
    p_agent_id: agent.id, p_phone: from, p_text: userText, p_image_url: newImageUrl,
  });
  if (burstErr) {
    console.error("burst add failed", burstErr);
    if (newImageUrl) {
      clearTurnClock(agent.id);
      await reply(from, "לא הצלחתי לשמור את התמונה. אפשר לנסות לשלוח אותה שוב?", agent.id);
      return;
    }
    // הטקסט לא נכנס לרצף. מחזירים אותו לתור ועונים תחת הנעילה, כמו הודעה רגילה.
    if (userText.trim()) {
      const queued = await requeueAgentTexts(agent.id, from, [userText]);
      if (!queued) {
        clearTurnClock(agent.id);
        await reply(from, "לא הצלחתי לקלוט את ההודעה. אפשר לשלוח אותה שוב?", agent.id);
        return;
      }
    }
    await runTurnUntilQuiet({
      agentId: agent.id,
      store: turnStore(),
      kicksLeft: 8,
      kick,
      runTurn: runQueued,
    });
    return;
  }

  const pendingNow = await freshPendingImages(agent.id);
  const quickType = QUICK_BURST_TYPES.has(String(msg.type)) && !forwardedPrefix(msg) && !newImageUrl;
  const photo = msg.type === "image" && !forwardedPrefix(msg);
  // תמונות ממתינות ישנות אינן אלבום שנפתח עכשיו. טקסט לא מחכה בגללן 4 שניות.
  // תמונה מהשניות האחרונות, מסמך, או הודעה מועברת - נשארים על החלון הארוך.
  // הודעה קולית: התמלול כבר היה חלק מההמתנה, אלא אם עוד הודעה בדרך
  const burstMs = photo
    ? IMAGE_BURST_WAIT_MS
    : quickType
    ? textBurstWaitMs({
      quickMs: QUICK_BURST_WAIT_MS,
      albumMs: BURST_WAIT_MS,
      pendingImages: pendingNow.length,
      newestImageAt: pendingNow.length ? await newestPendingImageAt(agent.id) : null,
      waitedMs: voiceKind && !(await sentNearby(from, msg.id, arrivedAt)) ? transcribeMs : null,
    })
    : BURST_WAIT_MS;
  await sleep(burstMs);
  const { data: nowSeq } = await supabase.rpc("whatsapp_burst_seq", { p_agent_id: agent.id });
  if (Number(nowSeq) !== Number(mySeq)) return; // הודעה מאוחרת יותר עונה על כל הרצף

  // תפוס: ממתינים עד שהנעילה מתיישנת (45 שניות בלי דופק) ותופסים שוב.
  // אם נשאר טקסט אחרי התקציב, waitUntil ממשיך. הלקיחה אטומית, אז תשובה אחת.
  await runTurnUntilQuiet({
    agentId: agent.id,
    store: turnStore(),
    kicksLeft: 8,
    kick,
    runTurn: runQueued,
  });
}

/** תור אחד על טקסט שכבר נאסף. נקרא רק כשהנעילה בידינו, או כשה-RPC עוד לא קיים. */
async function playTextTurn(opts: {
  agent: AgentRow;
  from: string;
  conv: ConversationState;
  msgId: string | null;
  text: string;
  image: string | null;
  signal?: AbortSignal;
  /** הטקסטים כפי שנלקחו, כולל סימון [[rq:n]], כדי שתקרת ההחזרה תישמר. */
  requeueTexts?: string[];
  /** ההודעה האחרונה ברצף הייתה הודעה קולית של הסוכן/ת (voice-reply.ts). */
  voiceNote?: boolean;
}): Promise<"work" | "idle"> {
  const { agent, from, conv } = opts;
  let turnText = opts.text;
  let turnImage = opts.image;
  const timing = newTurnTiming();
  const catalog = await attachCatalogImage(agent.id, from, conv, turnText);
  if (catalog.image) turnImage = catalog.image;
  turnText = withCatalogNote(turnText, catalog.note);
  if (!turnText.trim()) {
    await saveConversation(agent.id, from, conv);
    return "work";
  }
  conv.recent_note = await loadRecentPushesNote(supabase, agent.id);
  const content: Anthropic.ContentBlockParam[] = [];
  if (turnImage) content.push({ type: "image", source: { type: "url", url: turnImage } });
  content.push({ type: "text", text: turnText });
  conv.introduce = !(await assistantIntroduced(agent.id));
  // מסמך/הקלטה, או הודעה מועברת שבדיקת ההזרקה סימנה: קריאה בלבד
  const flaggedForward = hasForwardedGuard(turnText);
  const mediaTurn = hasMediaBlock(turnText) || flaggedForward;
  // לשון הפנייה בכל תור; הקראה רק להודעה קולית של הסוכן/ת, לא בתור של מסמך או מועברת
  const gender = genderOf(agent.gender);
  // "רק טקסט" נקרא רק כשהתור עומד לדבר; התקרות מתחילות לרוץ במקביל למודל.
  const voiceOff = !opts.voiceNote
    ? null
    : mediaTurn
    ? (flaggedForward ? "forwarded" : "media_turn")
    : !voiceReplyEnabled()
    ? "switch_off"
    : !(await voiceRepliesOn(supabase, agent.id))
    ? "text_only"
    : null;
  const speak = !!opts.voiceNote && !voiceOff;
  // הודעה קולית שהתשובה אליה תצא בכתב עוד לפני ההקראה (הדילוגים שאחריה: "voice reply skipped")
  if (voiceOff) console.log("voice reply off", agent.id, voiceOff);
  const voiceQuota = speak ? checkVoiceQuota(supabase, agent.id, String(agent.tier ?? "")) : null;
  conv.address_note = addressNote(gender, speak);
  let answer: string;
  const outbox: OutboxItem[] = [];
  const clock = takeTurnClock(agent.id, timing.startedAt);
  const logTiming = (outcome: "ok" | "error" | "aborted", sendMs?: number) =>
    recordTurnTiming(supabase, buildTimingRow({
      agentId: agent.id, outcome, timing, clock, turnStartedAt: timing.startedAt, sendMs,
    }));
  try {
    answer = await runAgentTurn({
      timing,
      supabase,
      agent,
      conv,
      outbox,
      userContent: content,
      userSummary: (turnImage ? "[תמונה] " : "") +
        (flaggedForward ? FORWARDED_FLAGGED_HISTORY : hasMediaBlock(turnText) ? mediaForHistory(turnText) : turnText),
      signal: opts.signal,
      ...(mediaTurn
        ? { allowedTools: MEDIA_TOOLS, deniedToolMessage: flaggedForward ? FORWARDED_FLAGGED_DENIED : MEDIA_TOOLS_DENIED }
        : {}),
    });
  } catch (err) {
    if (opts.signal?.aborted || (err as { name?: string })?.name === "AbortError") {
      await logTiming("aborted");
      if (abortedTurnPlan(conv.abortedToolNames || []) === "save") {
        await saveConversation(agent.id, from, conv);
        await reply(
          from,
          "התחלתי לטפל, אבל התשובה נקטעה. מה שכבר נשמר נשאר. אפשר לשאול אותי מה נעשה.",
          agent.id,
        );
        return "work";
      }
      await requeueOrFail(agent.id, from, opts.requeueTexts?.length ? opts.requeueTexts : [turnText]);
      return "work";
    }
    console.error("agent turn failed", err);
    await logTiming("error");
    if (opts.msgId) {
      await supabase.from("whatsapp_messages")
        .update({ error: String((err as Error)?.message || err) })
        .eq("wa_message_id", opts.msgId);
    }
    await replyAfterLlmFailure(from, agent.id, err, opts.msgId);
    return "work";
  }
  await saveConversation(agent.id, from, conv);
  // האזהרה מודבקת בקוד, ולכן אינה תלויה במה שהמודל כתב
  if (flaggedForward) answer = `${forwardedNotice()}\n\n${answer}`;
  const sendStartedAt = Date.now();
  const fullAnswer = answer + (await profileNudge(agent.id, conv));
  const spoke = voiceQuota !== null && await replyVoice(from, fullAnswer, agent.id, voiceQuota);
  if (!spoke) await reply(from, fullAnswer, agent.id);
  const sendMs = Date.now() - sendStartedAt;
  // האלבום עם הכיתוב הוצג. מסמנים את כולן, לא רק את הכתובת שנשלחה למודל.
  if (turnImage) {
    const shown = await pendingImagesForAsk(agent.id);
    await markImagesHandled(agent.id, urlsHandledByTurn(turnImage, shown.urls, shown.at));
  }
  if (outbox.length) await sendOutbox(from, outbox, agent.id);
  await maybeFairUseNotice(agent, from);
  // אחרי הכול, כדי שהכתיבה לא תעכב את הכפתורים. total_ms: מההודעה ועד סוף התור
  await logTiming("ok", sendMs);
  return "work";
}

async function playQueuedTurn(opts: {
  agent: AgentRow;
  from: string;
  conv: ConversationState;
  msgId: string | null;
  flushImages?: boolean;
  signal?: AbortSignal;
}): Promise<"work" | "idle"> {
  Object.assign(opts.conv, await loadConversation(opts.agent.id, opts.from));
  const { data: texts, error: takeErr } = await supabase.rpc("whatsapp_pending_texts_take", {
    p_agent_id: opts.agent.id,
  });
  if (takeErr) console.error("pending texts take failed", takeErr);
  const rawTexts = ((texts as string[]) || []);
  // rawTexts נשארים עם הסימונים: תור שחוזר לרצף שומר גם את סימון ההודעה הקולית
  const marks = takeQueueMarks(rawTexts);
  const queued = marks.texts.filter((t) => t.trim()).join("\n");
  opts.conv.pending_images = await freshPendingImages(opts.agent.id);
  if (!queued.trim()) {
    // בלי claim לפני ההחלטה: ריקון היה מסמן "נשאל" בלי לשאול, והמלצר היה שותק.
    if (shouldFlushPendingImages({
      flushImages: opts.flushImages === true,
      hasText: false,
      pendingImages: opts.conv.pending_images.length,
    })) {
      const unasked = await claimImageAsk(opts.agent.id);
      const ask = unsolicitedPhotoAsk({
        flushImages: true,
        hasText: false,
        pending: unasked,
        handled: [],
      });
      if (ask.length) {
        rememberAskedImages(imageAskSeen, opts.agent.id, ask);
        await flushImageBatch(opts.agent.id, opts.from, opts.conv, opts.conv.pending_images.length);
        await releaseOrphanClock(opts.agent.id);
        return "work";
      }
    }
    await releaseOrphanClock(opts.agent.id);
    return "idle";
  }
  if (opts.signal?.aborted) {
    await requeueOrFail(opts.agent.id, opts.from, rawTexts);
    return "idle";
  }
  return playTextTurn({
    ...opts,
    text: queued,
    requeueTexts: rawTexts,
    voiceNote: marks.lastIsVoice,
    image: await imageRecentEnoughForModel(opts.agent.id, opts.conv.pending_images),
  });
}

const MODEL_IMAGE_MAX_MS = 24 * 60 * 60 * 1000;

/** תור טקסט לא מראה למודל תמונה ישנה מ-24 שעות. הרשימה עצמה נשארת. */
async function imageRecentEnoughForModel(agentId: string, images: string[]): Promise<string | null> {
  if (!images.length) return null;
  const { data, error } = await supabase.from("whatsapp_conversations")
    .select("pending_image_at")
    .eq("agent_id", agentId)
    .maybeSingle();
  const ats = !error ? ((data?.pending_image_at as string[] | null) || []) : [];
  const stamp = ats.length === images.length ? ats[ats.length - 1] : "";
  const last = Date.parse(String(stamp || ""));
  if (Number.isFinite(last)) {
    return Date.now() - last > MODEL_IMAGE_MAX_MS ? null : images[images.length - 1];
  }
  const since = await pendingImagesSince(agentId);
  if (since != null && Date.now() - since > MODEL_IMAGE_MAX_MS) return null;
  return images[images.length - 1];
}

/** תמונה שכבר נשאלה ב-isolate הזה, ליממה. מגבה כשסימון המסד לא נשמר. */
const imageAskSeen = new Map<string, number>();

/**
 * מסמן את התמונות שעוד לא נשאלו. מערך ריק = כבר נשאלו, לא שואלים שוב.
 * כשל בסימון לא שותק, אבל לא חוזרים על אותה תמונה בתוך יממה.
 */
async function claimImageAsk(agentId: string): Promise<string[]> {
  const { data, error } = await supabase.rpc("whatsapp_pending_images_claim_ask", {
    p_agent_id: agentId,
  });
  if (!error) return (data as string[]) || [];
  if (!rpcMissing(error)) console.error("image ask claim failed", error);
  // לפי כתובת, לא לפי "הייתה שאלה". אלבום אחר עדיין נשאל.
  return urlsNotAskedRecently(imageAskSeen, agentId, await freshPendingImages(agentId));
}

async function pendingImagesForAsk(agentId: string): Promise<{ urls: string[]; at: (number | null)[] }> {
  const { data, error } = await supabase.from("whatsapp_conversations")
    .select("pending_images, pending_image_at")
    .eq("agent_id", agentId)
    .maybeSingle();
  if (error) {
    const urls = await freshPendingImages(agentId);
    return { urls, at: [] };
  }
  const urls = (data?.pending_images as string[]) || [];
  const raw = (data?.pending_image_at as string[] | null) || [];
  if (raw.length !== urls.length) return { urls, at: [] };
  return {
    urls,
    at: raw.map((stamp) => {
      const n = Date.parse(String(stamp || ""));
      return Number.isFinite(n) ? n : null;
    }),
  };
}

async function markImagesHandled(agentId: string, urls: string[]): Promise<void> {
  if (!urls.length) return;
  rememberAskedImages(imageAskSeen, agentId, urls);
  const { error } = await supabase.rpc("whatsapp_pending_images_mark_asked", {
    p_agent_id: agentId,
    p_urls: urls,
  });
  if (error && !rpcMissing(error)) console.error("image handled mark failed", error);
}

async function requeueOrFail(agentId: string, phone: string, texts: string[]): Promise<void> {
  const keep: string[] = [];
  let gaveUp = false;
  for (const text of texts) {
    const next = nextRequeue(text);
    if (next.giveUp) gaveUp = true;
    else if (next.text.trim()) keep.push(next.text);
  }
  if (keep.length) {
    const ok = await requeueAgentTexts(agentId, phone, keep);
    if (!ok) gaveUp = true;
  }
  if (gaveUp) {
    await reply(phone, "לא הספקתי לענות על ההודעה. אפשר לשלוח אותה שוב?", agentId);
  }
}

async function requeueAgentTexts(agentId: string, phone: string, texts: string[]): Promise<boolean> {
  const clean = texts.map((t) => t.trim()).filter(Boolean);
  if (!clean.length) return false;
  const { error } = await supabase.rpc("whatsapp_pending_texts_prepend", {
    p_agent_id: agentId,
    p_phone: phone,
    p_texts: clean,
  });
  if (error) {
    console.error("pending texts prepend failed", error);
    return false;
  }
  return true;
}

/** אחרי תור שלא בא מוואטסאפ (מייל): לרוקן טקסטים שנכנסו בזמן שהנעילה הייתה תפוסה. */
async function resumePendingTurns(agentId: string): Promise<boolean> {
  const { data: row } = await supabase.from("whatsapp_conversations")
    .select("wa_phone").eq("agent_id", agentId).maybeSingle();
  const phone = String(row?.wa_phone || "");
  if (!phone || phone === "unknown") return false;
  const { data: agent } = await supabase.from("agency_members")
    .select("id, agency_id, display_name, tier, gender")
    .eq("id", agentId)
    .maybeSingle();
  if (!agent) return false;
  const agentRow = {
    ...agent,
    tier: String(agent.tier ?? ""),
    agencies: (await loadAgency(supabase, agent.agency_id, "name")) as { name?: string } | null,
  } as unknown as AgentRow;
  const conv = await loadConversation(agentId, phone);
  const result = await runTurnUntilQuiet({
    agentId,
    store: turnStore(),
    retryBusy: false,
    waitForLockMs: 1500,
    kicksLeft: 0,
    runTurn: () => playQueuedTurn({
      agent: agentRow, from: phone, conv, msgId: null, flushImages: false,
    }),
  });
  return result.leftPending || result.skippedBusy;
}

/** שרשרת אחת בתוך אותו worker. בין workers הלקיחה האטומית של pending_texts מונעת תשובה כפולה. */
const activeDrains = new Set<string>();

function kickPendingDrain(agentId: string, kicksLeft: number): void {
  if (kicksLeft <= 0 || activeDrains.has(agentId)) return;
  activeDrains.add(agentId);
  const work = (async () => {
    let left = kicksLeft;
    while (left > 0) {
      const more = await resumePendingTurns(agentId);
      if (!more) break;
      left -= 1;
    }
  })().finally(() => {
    activeDrains.delete(agentId);
  });
  try {
    EdgeRuntime.waitUntil(work);
  } catch (err) {
    activeDrains.delete(agentId);
    console.error("pending drain kick failed", err);
  }
}

async function holdAgentTurn(
  agentId: string,
  run: (ctx: { signal: AbortSignal }) => Promise<void>,
): Promise<TurnLockResult> {
  // כמה שניות, לא דקות: הסבב של המייל לא מחכה לנעילה ארוכה.
  return await runTurnUntilQuiet({
    agentId,
    store: turnStore(),
    maxTurns: 1,
    retryBusy: false,
    waitForLockMs: 3_000,
    kicksLeft: 8,
    kick: () => kickPendingDrain(agentId, 8),
    runTurn: async (ctx) => {
      if (ctx.signal.aborted) return "idle";
      await run({ signal: ctx.signal });
      return "work";
    },
  });
}


/**
 * שורת תזכורת על פרופיל חסר, או מחרוזת ריקה.
 *
 * נכתבת בקוד ולא מבוקשת מהמודל: הוראה בפרומפט הייתה חוזרת בכל תשובה או
 * נשכחת, ואין דרך לדעת איזה מהשניים. כאן יש תקרה - פעם בשבוע
 * (‏`whatsapp_profile_nudge_claim`, אטומית) - ואין תזכורת בתור שבו הסוכן/ת
 * כבר עוסק/ת בפרופיל. הקריאה מחדש של הפרופיל היא **אחרי** התור, כדי שמה
 * שנשלח בו עצמו לא יוזכר כחסר.
 */
async function profileNudge(agentId: string, conv: ConversationState): Promise<string> {
  if (conv.profile_touched) return "";
  const gaps = profileGaps(await loadProfile(supabase, agentId));
  if (!gaps.length) return "";
  const { data: ok, error } = await supabase.rpc("whatsapp_profile_nudge_claim", { p_agent_id: agentId });
  if (error || !ok) return "";
  const example = gaps[0] === "תמונת פרופיל"
    ? "למשל תמונה שלך עם הכיתוב \"תמונת פרופיל\""
    : "למשל \"אני 12 שנה בתחום, מתמחה במגורים בעפולה\"";
  return `\n\n💡 בדף הסוכן/ת שלך באתר עדיין חסר: ${gaps.join(", ")}. ` +
    `אפשר פשוט לשלוח לי את זה כאן - ${example}.`;
}

/**
 * אירוע מסירה על הודעה **יוצאת** שלנו: sent → delivered → read, או failed.
 *
 * הדירוג והכתיבה נעשים ב-`record_whatsapp_status` במסד ולא כאן, כי האירועים
 * מגיעים בסדר לא מובטח — `delivered` אחרי `read` הוא מצב תקין ברשת איטית,
 * ובדיקה-ואז-עדכון משני שלבים בקוד הייתה מורידה הודעה שנקראה בחזרה
 * ל"נמסרה". שם זו שאילתה אחת אטומית.
 */
async function handleStatus(st: Record<string, any>, phoneNumberId: string): Promise<void> {
  const id: string | undefined = st?.id;
  const status: string | undefined = st?.status;
  if (!id || !status) return;
  // ‏timestamp מגיע כשניות (מחרוזת), לא כמילישניות
  const seconds = Number(st.timestamp);
  const at = Number.isFinite(seconds) && seconds > 0
    ? new Date(seconds * 1000).toISOString()
    : null;

  // הקוד והכותרת הם כל מה שמסביר למה הודעה לא הגיעה — בלעדיהם failed הוא
  // "נכשל" בלי סיבה, וזה לא שווה הרבה יותר משתיקה
  const err = Array.isArray(st.errors) ? st.errors[0] : null;
  const detail = err
    ? [err.code, err.title, err.message].filter(Boolean).join(" · ").slice(0, 300)
    : null;

  // תשובה קולית ש-Meta קיבלה ואז דחתה (פורמט, קודק): הטקסט לא יצא, כי השליחה
  // החזירה 200. ה-failed נכתב כאן בעדכון מותנה, וזו גם התפיסה: רק מי שהעביר/ה
  // את השורה ל-failed שולח/ת את הטקסט, גם כשאותו failed מגיע פעמיים במקביל.
  const voiceRow = status === "failed"
    ? (await supabase.from("whatsapp_messages")
      .update({ status: "failed", status_at: at ?? new Date().toISOString(), ...(detail ? { status_detail: detail } : {}) })
      .eq("wa_message_id", id).eq("direction", "out").eq("msg_type", "voice")
      .or("status.is.null,status.neq.failed")
      .select("wa_phone, agent_id, body, created_at")
      .maybeSingle()).data
    : null;

  const { error } = await supabase.rpc("record_whatsapp_status", {
    p_wa_message_id: id,
    p_status: status,
    p_at: at,
    p_detail: detail,
  });
  if (error) console.error("status update failed", error);

  if (voiceRow?.agent_id && voiceRow.body &&
    Date.now() - Date.parse(voiceRow.created_at) < 30 * 60_000) {
    console.warn("voice reply failed after send, sending text", voiceRow.agent_id, detail);
    await withSender(phoneNumberId, () => reply(voiceRow.wa_phone, voiceRow.body, voiceRow.agent_id));
  }
}

async function handlePayload(payload: Record<string, any>): Promise<void> {
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      // ‏Meta שולחת את שם הפרופיל בוואטסאפ לצד ההודעה (‏contacts[].profile.name),
      // לא בתוכה. הוא מוצמד להודעה כאן כדי שהבוט הציבורי יוכל לשמור חיפוש
      // בלחיצה אחת, בלי לעצור לשאול "איך קוראים לך?".
      const profileNames = new Map<string, string>();
      for (const c of change.value?.contacts || []) {
        const name = String(c?.profile?.name || "").trim();
        if (c?.wa_id && name) profileNames.set(String(c.wa_id), name);
      }
      // המספר שההודעות הגיעו אליו. כל מה שנשלח בתוך הטיפול - כולל הודעת
      // הכשל - יוצא ממנו (withSender, ‏whatsapp.ts). ‏handleMessage קורא אותו
      // מההודעה כדי לנתב.
      const phoneNumberId = String(change.value?.metadata?.phone_number_id || "").trim();
      for (const msg of change.value?.messages || []) {
        msg._phone_number_id = phoneNumberId;
        await withSender(phoneNumberId, async () => {
          try {
            if (profileNames.has(msg.from)) msg._profile_name = profileNames.get(msg.from);
            await handleMessage(msg);
          } catch (err) {
            console.error("message handling failed", err);
            // גם כשל מחוץ ל-try של המודל לא משאיר את הפונה בלי תשובה.
            // סוכן/ת פעיל/ה מקבל/ת קישור לאזור האישי. לקוח/ה, בעלים, חותם/ת
            // וגולש/ת לא. כשל בשליחה כאן לא מונע טיפול ב-statuses שבהמשך.
            const from = String(msg?.from || "");
            if (!from) return;
            try {
              // במספר הציבורי אין סוכנים: גם סוכן/ת שכתב/ה אליו הוא/היא גולש/ת שם.
              const { data: who } = isPublicNumber(phoneNumberId)
                ? { data: null }
                : await supabase.from("agency_members")
                  .select("id")
                  .eq("phone_e164", from)
                  .eq("active", true)
                  .limit(1);
              const agentId = who?.[0]?.id ? String(who[0].id) : null;
              // בוט ציבורי כבוי: שולח/ת לא מוכר/ת לא מקבל/ת הודעת כשל.
              // ההודעה הקבועה יוצאת רק במסלול הרגיל, כמו קודם.
              if (!agentId && !publicBotEnabled) return;
              await replyAfterLlmFailure(from, agentId, err, msg?.id ? String(msg.id) : null);
            } catch (sendErr) {
              console.error("llm failure reply failed", sendErr);
            }
          }
        });
      }
      // ‏statuses מגיעים לאותו וובהוק. עד היום הם נזרקו, ולכן "נשלח" היה כל
      // מה שהיומן ידע לומר על הודעה יוצאת.
      for (const st of change.value?.statuses || []) {
        try {
          await handleStatus(st, phoneNumberId);
        } catch (err) {
          console.error("status handling failed", err);
        }
      }
    }
  }
}

// ‏waitUntil של ה-Edge Runtime - גלובלי של Supabase ש-deno check אינו מכיר
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

/** עבודה שממשיכה אחרי שהתשובה חזרה לקורא (Meta, או pg_cron). */
function inBackground(work: Promise<unknown>): void {
  EdgeRuntime.waitUntil(work);
}

// ---------------------------------------------------------------------------
// שאלה תפעולית. היומן וההיסטוריה נכתבים כמו הודעה יוצאת של גבריאלה,
// בלי להזיז את last_message_at (הוא לא חלון 24 השעות של ההודעה הנכנסת).

function opsTapDb(): OpsTapDb {
  return {
    async agentIdByPhone(phone) {
      const { data, error } = await supabase.from("agency_members")
        .select("id")
        .eq("phone_e164", phone)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data?.id ? String(data.id) : null;
    },
    async sentButton(agentId, purpose, buttonId) {
      const { data, error } = await supabase.from("whatsapp_ops_questions")
        .select("button_ids, followup_button_ids")
        .eq("agent_id", agentId)
        .eq("purpose", purpose)
        .eq("status", "sent")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return false;
      const ids = [
        ...((data.button_ids as string[] | null) ?? []),
        ...((data.followup_button_ids as string[] | null) ?? []),
      ];
      return ids.includes(buttonId);
    },
    async insertAnswer(row) {
      const { error } = await supabase.from("whatsapp_ops_answers").insert({
        agent_id: row.agent_id,
        purpose: row.purpose,
        button_id: row.button_id,
        button_title: row.button_title,
        answered_at: row.answered_at,
      });
      if (error) throw new Error(error.message);
    },
  };
}

function opsQuestionDb(): OpsQuestionDb {
  return {
    async getAgent(id) {
      const { data, error } = await supabase.from("agency_members")
        .select("id, tier, phone_e164, active, billing_status")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data?.id) return null;
      return {
        id: String(data.id),
        tier: data.tier == null ? null : String(data.tier),
        phone: data.phone_e164 == null ? null : String(data.phone_e164),
        active: data.active === true,
        billing_status: data.billing_status == null ? null : String(data.billing_status),
      };
    },
    async whatsappOff(agentId) {
      const prefs = await supabase.from("agent_notification_preferences")
        .select("whatsapp_types, whatsapp_off_types")
        .eq("agent_id", agentId)
        .maybeSingle();
      if (prefs.error) throw new Error(prefs.error.message);
      const known = await supabase.rpc("notification_known_types");
      if (known.error) throw new Error(known.error.message);
      const types = Array.isArray(known.data) ? known.data.map((t) => String(t)) : [];
      return whatsappFullyOptedOut({
        whatsapp_types: (prefs.data?.whatsapp_types as string[] | null) ?? null,
        whatsapp_off_types: (prefs.data?.whatsapp_off_types as string[] | null) ?? null,
      }, types);
    },
    async lastInboundAt(phone) {
      const { data, error } = await supabase.from("whatsapp_messages")
        .select("created_at")
        .eq("wa_phone", phone)
        .eq("direction", "in")
        .neq("msg_type", "reaction")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data?.created_at ? String(data.created_at) : null;
    },
    async priorWaIds(agentId, purpose) {
      const { data, error } = await supabase.from("whatsapp_ops_questions")
        .select("wa_message_ids")
        .eq("agent_id", agentId)
        .eq("purpose", purpose)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return ((data?.wa_message_ids as string[] | null) ?? []).map((id) => String(id));
    },
    async claim(row) {
      const { data, error } = await supabase.rpc("whatsapp_ops_question_claim", {
        p_agent: row.agentId,
        p_purpose: row.purpose,
        p_body: row.body,
        p_button_ids: row.buttonIds,
        p_followup_body: row.followupBody,
        p_followup_button_ids: row.followupButtonIds,
        p_retry: row.retry,
      });
      if (error) throw new Error(error.message);
      return String(data ?? "");
    },
    async markSent(agentId, purpose, waIds, status, errorText) {
      const { error } = await supabase.from("whatsapp_ops_questions").update({
        status,
        wa_message_ids: waIds,
        error: errorText,
      }).eq("agent_id", agentId).eq("purpose", purpose);
      if (error) throw new Error(error.message);
    },
    async appendHistory(agentId, phone, lastInbound, assistantText, note) {
      // הזוג נבנה בלי לקרוא את ההיסטוריה. ההצמדה אטומית במסד (||).
      const entries = appendOpsHistory([], assistantText, note);
      const { error } = await supabase.rpc("whatsapp_ops_history_append", {
        p_agent: agentId,
        p_phone: phone,
        p_last_inbound: lastInbound,
        p_entries: entries,
      });
      if (error) throw new Error(error.message);
    },
    async logOutbound(row) {
      const { error } = await supabase.from("whatsapp_messages").insert({
        ...senderStamp(),
        wa_message_id: row.waMessageId,
        direction: "out",
        wa_phone: row.phone,
        agent_id: row.agentId,
        msg_type: "interactive",
        body: row.body,
        status: row.waMessageId ? "sent" : null,
        error: row.error,
      });
      if (error) throw new Error(error.message);
    },
    async sendWindowOpen(atIso) {
      // אותו חלון של הסוכנים: 08:00-21:00, שישי עד 13:00, שבת סגורה.
      const { data, error } = await supabase.rpc("notification_send_window_open", { p_at: atIso });
      if (error) throw new Error(error.message);
      return data === true;
    },
  };
}

// ---------------------------------------------------------------------------
Deno.serve(async (req: Request) => {
  const url = new URL(req.url);

  // אימות הוובהוק מול Meta בהגדרה הראשונית (וכל פעם שמעדכנים את הכתובת)
  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");
    if (mode === "subscribe" && verifyToken && token === verifyToken) {
      return new Response(challenge || "", {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }
    return new Response("forbidden", { status: 403 });
  }

  if (req.method !== "POST") {
    return new Response("method not allowed", { status: 405 });
  }

  // ‏קליטה מהמייל (‏docs/email-intake.md). ‏pg_cron קורא לאותה פונקציה ולא
  // לפונקציה נפרדת, כי המייל נכנס **לאותה שיחה**: אותו עוזר, אותה היסטוריה,
  // ואותה `reply` — והתשובה של הסוכן/ת בוואטסאפ ממשיכה ממנו. הקורא כאן אינו
  // Meta ואין לו חתימת HMAC, ולכן האימות הוא של הקוראים הפנימיים.
  // ‏הצעות של גבריאלה על נכס חדש - שת"פ וסרטון (‏property-offers.ts). אותו
  // אימות פנימי של קליטת המייל, מאותה סיבה: הקורא הוא pg_cron ולא Meta.
  if (url.searchParams.get("task") === "building-developer-ask") {
    const auth = authorizeInternalCaller(req);
    if (!auth.ok) {
      return new Response(JSON.stringify({ error: auth.error, detail: auth.detail }), {
        status: auth.status,
        headers: { "Content-Type": "application/json" },
      });
    }
    inBackground(
      runBuildingDeveloperAsks(supabase)
        .then((r) => console.log("building developer asks", JSON.stringify(r)))
        .catch((err) => console.error("building developer asks failed", err)),
    );
    return new Response(JSON.stringify({ accepted: true }), {
      status: 202,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (url.searchParams.get("task") === "property-offers") {
    const auth = authorizeInternalCaller(req);
    if (!auth.ok) {
      return new Response(JSON.stringify({ error: auth.error, detail: auth.detail }), {
        status: auth.status,
        headers: { "Content-Type": "application/json" },
      });
    }
    inBackground(
      runPropertyOffers(supabase)
        .then((r) => console.log("property offers", JSON.stringify(r)))
        .catch((err) => console.error("property offers failed", err)),
    );
    return new Response(JSON.stringify({ accepted: true }), {
      status: 202,
      headers: { "Content-Type": "application/json" },
    });
  }

  // ‏תיאום ביקור עם הבעלים והמתווכים (‏showing-coord.ts) - כל דקה, רק כשיש מה
  // לשלוח. אותו אימות פנימי.
  if (url.searchParams.get("task") === "showing-coord") {
    const auth = authorizeInternalCaller(req);
    if (!auth.ok) {
      return new Response(JSON.stringify({ error: auth.error, detail: auth.detail }), {
        status: auth.status,
        headers: { "Content-Type": "application/json" },
      });
    }
    inBackground(
      runShowingCoord(supabase)
        .then((r) => console.log("showing coord", JSON.stringify(r)))
        .catch((err) => console.error("showing coord failed", err)),
    );
    return new Response(JSON.stringify({ accepted: true }), {
      status: 202,
      headers: { "Content-Type": "application/json" },
    });
  }

  // ‏שמירת המטמון של שני הבוטים (החלון לכל בוט ב-`ai_cache_warm_targets`, ‏docs/platform-costs.md, "המטמון של
  // גבריאלה"). ‏pg_cron קורא כל 5 דקות, ורק כש-`ai_cache_warm_targets()` מחזירה
  // בוט שהמטמון שלו עומד לפוג; היא גם מה שנבדק כאן שוב, כדי שקריאה ידנית לא
  // תכתוב מטמון של שעה סתם.
  if (url.searchParams.get("task") === "cache-warm") {
    const auth = authorizeInternalCaller(req);
    if (!auth.ok) {
      return new Response(JSON.stringify({ error: auth.error, detail: auth.detail }), {
        status: auth.status,
        headers: { "Content-Type": "application/json" },
      });
    }
    const { data: targets, error } = await supabase.rpc("ai_cache_warm_targets");
    if (error) {
      console.error("cache warm targets failed", error.message);
      return new Response(JSON.stringify({ error: "targets_failed" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
    const due = (targets ?? []) as string[];
    const warm = async (name: string, fn: () => Promise<Anthropic.Message>) => {
      try {
        const r = await fn();
        const u = r.usage as unknown as Record<string, number | undefined>;
        return { name, cache_read: u.cache_read_input_tokens ?? 0, cache_write: u.cache_creation_input_tokens ?? 0 };
      } catch (err) {
        console.error("cache warm failed", name, err);
        return { name, error: String((err as Error).message || err).slice(0, 200) };
      }
    };
    const results = await Promise.all([
      ...(due.includes("gabriela_agent") ? [warm("gabriela_agent", async () => warmPromptCache(await cadenceButtonOn(), await routeFlagOn(supabase)))] : []),
      ...(due.includes("gabriela_public") ? [warm("gabriela_public", () => warmPublicPromptCache(supabase))] : []),
    ]);
    console.log("cache warm", JSON.stringify(results));
    return new Response(JSON.stringify({ results }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  // ‏התראות צוות ההטמעה (‏csm-notify.ts, ‏docs/csm-adoption.md) - pg_cron כל דקה,
  // רק כש-csm_notify_wa_ready(). אותו אימות פנימי.
  if (url.searchParams.get("task") === "csm-notify") {
    const auth = authorizeInternalCaller(req);
    if (!auth.ok) {
      return new Response(JSON.stringify({ error: auth.error, detail: auth.detail }), {
        status: auth.status,
        headers: { "Content-Type": "application/json" },
      });
    }
    inBackground(
      runCsmNotify(supabase)
        .then((r) => console.log("csm notify", JSON.stringify(r)))
        .catch((err) => console.error("csm notify failed", err)),
    );
    return new Response(JSON.stringify({ accepted: true }), {
      status: 202,
      headers: { "Content-Type": "application/json" },
    });
  }

  // ‏סיכום מחדש של שיחות הטמעה שנכשלו (‏csm_call_reruns): שיחה אחת בכל קריאה, והתור,
  // העצירה והסרת ה-job במסד (‏csm_call_rerun_claim). אותו אימות פנימי.
  if (url.searchParams.get("task") === "csm-calls-rerun") {
    const auth = authorizeInternalCaller(req);
    if (!auth.ok) {
      return new Response(JSON.stringify({ error: auth.error, detail: auth.detail }), {
        status: auth.status,
        headers: { "Content-Type": "application/json" },
      });
    }
    inBackground((async () => {
      const { data: callId, error } = await supabase.rpc("csm_call_rerun_claim");
      if (error) throw new Error(error.message);
      if (!callId) return;
      const r = await processAndReviewCsmCall(supabase, String(callId));
      console.log("csm call rerun", callId, r.ok ? "ok" : r.error);
    })().catch((err) => console.error("csm call rerun failed", err)));
    return new Response(JSON.stringify({ accepted: true }), {
      status: 202,
      headers: { "Content-Type": "application/json" },
    });
  }

  // ‏העצה היומית מהמנטור לצוות ההטמעה (‏csm-notify.ts) - pg_cron כל 10 דקות, רק
  // כש-csm_mentor_tip_ready(). אותו אימות פנימי.
  if (url.searchParams.get("task") === "csm-mentor-tips") {
    const auth = authorizeInternalCaller(req);
    if (!auth.ok) {
      return new Response(JSON.stringify({ error: auth.error, detail: auth.detail }), {
        status: auth.status,
        headers: { "Content-Type": "application/json" },
      });
    }
    inBackground(
      runCsmMentorTips(supabase)
        .then((r) => console.log("csm mentor tips", JSON.stringify(r)))
        .catch((err) => console.error("csm mentor tips failed", err)),
    );
    return new Response(JSON.stringify({ accepted: true }), {
      status: 202,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (url.searchParams.get("task") === "email-intake") {
    const auth = authorizeInternalCaller(req);
    if (!auth.ok) {
      return new Response(JSON.stringify({ error: auth.error, detail: auth.detail }), {
        status: auth.status,
        headers: { "Content-Type": "application/json" },
      });
    }
    inBackground(
      runEmailIntake({ supabase, reply, loadConversation, saveConversation, holdTurn: holdAgentTurn })
        .then((r) => console.log("email intake", JSON.stringify(r)))
        .catch((err) => console.error("email intake failed", err)),
    );
    return new Response(JSON.stringify({ accepted: true }), {
      status: 202,
      headers: { "Content-Type": "application/json" },
    });
  }

  // שאלה תפעולית לסוכן/ת אחד/ת (ops-question.ts). הקורא הוא אופרטור עם
  // מפתח service_role, לא Meta ולא pg_cron: סוד ה-cron אינו מספיק.
  // התשובה סינכרונית, כי סירוב (חלון, מסלול, כפילות) חייב לחזור לקורא.
  if (url.searchParams.get("task") === "ops-question") {
    const auth = authorizeInternalCaller(req);
    const refused = opsQuestionAuthRefusal(auth);
    if (refused) {
      return new Response(JSON.stringify({ error: refused.error, detail: refused.detail }), {
        status: refused.status,
        headers: { "Content-Type": "application/json" },
      });
    }
    let input: unknown;
    try {
      input = await req.json();
    } catch {
      return new Response(JSON.stringify({ error: "bad_json" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    try {
      const result = await runOpsQuestion({
        db: opsQuestionDb(),
        input,
        sendButtons,
        sendCta: sendCtaUrl,
      });
      return new Response(JSON.stringify(result.body), {
        status: result.status,
        headers: { "Content-Type": "application/json" },
      });
    } catch (err) {
      console.error("ops question failed", err);
      return new Response(JSON.stringify({ error: "db_error" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  }

  const rawBody = await req.text();

  if (!appSecret) {
    console.error("WHATSAPP_APP_SECRET is not configured - refusing to process");
    return new Response("misconfigured", { status: 500 });
  }
  const signatureOk = await verifySignature(
    rawBody,
    req.headers.get("x-hub-signature-256"),
    appSecret,
  );
  if (!signatureOk) {
    return new Response("invalid signature", { status: 401 });
  }

  let payload: Record<string, any>;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    // גוף פגום לא ישתפר בניסיון חוזר — 200 כדי ש-Meta תפסיק לשלוח אותו
    return new Response("EVENT_RECEIVED", { status: 200 });
  }

  // ‏Meta מצפה ל-200 תוך שניות ספורות ומנסה שוב אחרת. סבב LLM + כלים לוקח
  // יותר מזה, לכן מאשרים מיד וממשיכים לעבד ברקע.
  inBackground(handlePayload(payload));

  return new Response("EVENT_RECEIVED", { status: 200 });
});
