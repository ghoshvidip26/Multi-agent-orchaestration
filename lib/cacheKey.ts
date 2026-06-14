/**
 * Extracts the core product/topic keyword from a user prompt for cache lookup.
 * 
 * Strategy:
 * 1. Remove common filler words (stopwords) and query modifiers
 * 2. Extract the most meaningful noun/product keyword(s)
 * 3. Return a short, normalized key that similar queries will converge on
 * 
 * Examples:
 *   "macbook for software development" → "macbook"
 *   "best macbook for coding work" → "macbook"
 *   "find me a gaming laptop under 2000" → "gaming laptop"
 *   "lenovo legion pro 5 review" → "lenovo legion"
 *   "best headphones for music" → "headphones"
 */

const STOPWORDS = new Set([
    // Articles & determiners
    "a", "an", "the", "this", "that", "these", "those",
    // Prepositions
    "for", "in", "on", "at", "to", "of", "with", "from", "by", "about", "into",
    // Verbs & auxiliaries
    "is", "are", "was", "were", "be", "been", "being", "do", "does", "did",
    "have", "has", "had", "can", "could", "will", "would", "should", "shall",
    "find", "get", "buy", "search", "show", "give", "tell", "recommend",
    "suggest", "compare", "look", "looking",
    // Adjectives / modifiers commonly used in shopping queries
    "best", "top", "good", "great", "nice", "cheap", "affordable", "expensive",
    "new", "latest", "popular", "most", "really", "very", "some", "any",
    // Pronouns
    "i", "me", "my", "we", "our", "you", "your", "it", "its",
    // Conjunctions
    "and", "or", "but", "so", "if", "then",
    // Purpose/context words (these describe use-case, not the product)
    "purposes", "purpose", "work", "working", "use", "using", "development",
    "developing", "coding", "programming", "software", "professional",
    "personal", "home", "office", "school", "college", "student",
    "budget", "under", "over", "around", "between", "within",
    // Misc
    "please", "want", "need", "like", "something", "anything",
]);

// Known product categories — if matched, keep them as part of the key
const PRODUCT_KEYWORDS = new Set([
    "laptop", "macbook", "iphone", "ipad", "airpods", "headphones", "keyboard",
    "mouse", "monitor", "tablet", "phone", "camera", "watch", "speaker",
    "desktop", "pc", "gpu", "processor", "ssd", "ram", "chromebook",
    "gaming", "ultrabook", "notebook",
]);

// Known brands — always keep as part of the key
const BRAND_KEYWORDS = new Set([
    "apple", "lenovo", "dell", "hp", "asus", "acer", "razer", "msi",
    "samsung", "sony", "lg", "microsoft", "google", "oneplus", "nothing",
    "bose", "logitech", "corsair", "steelseries", "hyperx",
    "legion", "thinkpad", "xps", "rog", "zephyrus", "surface",
    "macbook", "imac", "airpods", "galaxy", "pixel",
]);

export function generateCacheKey(prompt: string): string {
    const normalized = prompt
        .toLowerCase()
        .trim()
        .replace(/[^\w\s]/g, "")  // remove punctuation
        .replace(/\s+/g, " ");     // collapse whitespace

    const words = normalized.split(" ");

    // Extract meaningful words: brands + product keywords + remaining nouns
    const brands: string[] = [];
    const products: string[] = [];
    const others: string[] = [];

    for (const word of words) {
        if (STOPWORDS.has(word)) continue;

        if (BRAND_KEYWORDS.has(word)) {
            brands.push(word);
        } else if (PRODUCT_KEYWORDS.has(word)) {
            products.push(word);
        } else if (word.length > 2) {
            // Keep numbers (like model numbers) and other meaningful words
            others.push(word);
        }
    }

    // Build the key with priority: brands first, then product types, then others
    // Limit to max 3 tokens to keep keys short and matchable
    const keyParts = [...brands, ...products, ...others].slice(0, 3);

    if (keyParts.length === 0) {
        // Fallback: use first 3 non-stopword tokens
        const fallback = words.filter(w => !STOPWORDS.has(w) && w.length > 1).slice(0, 3);
        return fallback.join(" ") || normalized.slice(0, 30);
    }

    return keyParts.join(" ");
}
