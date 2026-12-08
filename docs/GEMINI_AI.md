# Gemini listing AI — free tier setup

1. In https://aistudio.google.com/api-keys create a dedicated Inkcredible project/key. Verify the project is Free Tier with no linked billing account. Do not enable billing.
2. Put INKCREDIBLE_GEMINI_API_KEY in the store service's private environment, never GitHub, chat, Android, or public configuration. Set INKCREDIBLE_GEMINI_FREE_TIER_CONFIRMED=1 only after checking the project.
3. Restart the store service after the backend is deployed. Test a nonconfidential product photo through the app.
4. Keep billing disabled. The confirmation flag is an operator assertion, not an independent billing check; if the project is upgraded the same key may incur charges. Disable the feature before changing billing.
5. Google may use free-tier photo/prompt data to improve its products. Never send customer photos, personal information, confidential designs or order data. The app asks for explicit approval; manual listing is always available.

The only provider is the fixed Gemini 3.1 Flash-Lite endpoint. No paid fallback, search grounding, or automatic retry. No automatic product publication. The previous local Ollama option was removed before deployment.
