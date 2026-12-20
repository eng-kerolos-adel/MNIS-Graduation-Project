/**
 * Maps free clinical text (diagnosis, complaint, visit reason, drug names) to a syndrome bucket.
 * Shared by the in-backend epidemiology engine and the live counts sent to the ministry AI service.
 * Anything that matches no syndrome falls into CRITICAL_ER_SURGE.
 */
export type SyndromeKey =
  | 'RESPIRATORY_ILI'
  | 'ENTERIC_GI'
  | 'VECTOR_FEBRILE'
  | 'CARDIOMETABOLIC'
  | 'ANTIMICROBIAL_SURGE'
  | 'CRITICAL_ER_SURGE';

export function classifyClinicalSignal(text: string): SyndromeKey {
  const s = text.toLowerCase();
  if (
    /resp|cough|pneum|asthma|bronch|flu|influenza|fever|تنفس|صدر|سعال|التهاب رئوي|انفلونزا|ربو|كحة/.test(
      s,
    )
  ) {
    return 'RESPIRATORY_ILI';
  }
  if (/gastro|diarrh|vomit|enter|stomach|dehydr|معوي|اسهال|قيء|مغص|جفاف/.test(s)) {
    return 'ENTERIC_GI';
  }
  if (/dengue|malaria|vector|rash|hemorrh|حمى|ضنك|نواقل|فيروس/.test(s)) {
    return 'VECTOR_FEBRILE';
  }
  if (/augmentin|amox|azithro|ceftri|cipro|antibiotic|مضاد|أوغمنتين|أزيثرو|سيف/.test(s)) {
    return 'ANTIMICROBIAL_SURGE';
  }
  if (/cardio|hyper|diabet|insulin|angina|stroke|ضغط|سكر|قلب|أنسولين/.test(s)) {
    return 'CARDIOMETABOLIC';
  }
  return 'CRITICAL_ER_SURGE';
}
