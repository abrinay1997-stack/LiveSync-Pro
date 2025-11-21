import { GoogleGenAI } from "@google/genai";
import { AppState, CalculationResult } from "../types";

export const analyzeSystem = async (state: AppState, result: CalculationResult): Promise<string> => {
  const apiKey = process.env.API_KEY;
  if (!apiKey) throw new Error("API Key not found");

  const ai = new GoogleGenAI({ apiKey });

  const prompt = `
    Act as a world-class Systems Engineer for Live Audio.
    Analyze the following sound system configuration and calculation results.
    
    **Environment:**
    - Temp: ${state.temperature}C, Humidity: ${state.humidity}%
    - Venue: ${state.venueType}, Ground: ${state.groundType}
    - Speed of Sound: ${result.soundSpeed.toFixed(2)} m/s
    
    **Main System:**
    - Config: ${state.mainPASetup.toUpperCase()} (${state.mainPASetup === 'stereo' ? 'L+R Arrays' : 'Single Mono Array'})
    - Model: ${state.paModel}
    - Boxes per Side: ${state.paBoxCount}
    - Sub Alignment Delay Needed: ${result.subAlignmentDelay.toFixed(2)}ms
    
    **Delay Inventory:**
    ${result.towers.map(t => {
      const towerConfig = state.towers.find(src => src.id === t.id);
      if (!towerConfig) return '';
      return `- ${t.id}: ${towerConfig.count} towers @ ${t.distanceMeters.toFixed(1)}m. Delay: ${t.delayTime.toFixed(2)}ms. SPL: ${t.splAtTarget.toFixed(1)}dB`;
    }).join('\n')}
    
    **Logistics:**
    - Total Boxes to Hang: ${result.logistics.totalBoxes}
    - Est. Total Weight: ${result.logistics.totalWeight} kg
    
    **Task:**
    1. Critique the environmental impact on high frequencies based on humidity.
    2. Verify if the delay times seem plausible for the distances (approx 2.9ms/m).
    3. Suggest any safety concerns regarding the physical deployment (weight/wind) for a ${state.venueType} venue.
    4. Provide one "Pro Tip" regarding the ${state.mainPASetup} configuration used here.
    
    Keep the response concise (max 250 words), technical, and formatted in Markdown.
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });
    return response.text || "Could not generate analysis.";
  } catch (error) {
    console.error("Gemini Analysis Error:", error);
    return "Error connecting to AI analysis service.";
  }
};