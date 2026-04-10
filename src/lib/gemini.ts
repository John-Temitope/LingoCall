import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export async function translateText(text: string, targetLanguage: string) {
  if (!text || !targetLanguage) return text;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Translate the following text to ${targetLanguage}. Return ONLY the translated text, no explanations or extra characters: "${text}"`,
    });

    return response.text || text;
  } catch (error) {
    console.error("Translation error:", error);
    return text;
  }
}

export const SUPPORTED_LANGUAGES = [
  { name: "English", code: "en-US" },
  { name: "Yoruba", code: "yo-NG" },
  { name: "Igbo", code: "ig-NG" },
  { name: "Hausa", code: "ha-NG" },
  { name: "Spanish", code: "es-ES" },
  { name: "French", code: "fr-FR" },
  { name: "German", code: "de-DE" },
  { name: "Chinese", code: "zh-CN" },
  { name: "Japanese", code: "ja-JP" },
  { name: "Korean", code: "ko-KR" },
  { name: "Arabic", code: "ar-SA" },
  { name: "Russian", code: "ru-RU" },
  { name: "Portuguese", code: "pt-PT" },
  { name: "Italian", code: "it-IT" },
  { name: "Hindi", code: "hi-IN" },
];
