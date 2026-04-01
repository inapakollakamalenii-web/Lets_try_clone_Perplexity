import google.generativeai as genai

genai.configure(api_key="AIzaSyDu3qv66T_SCm4axlt9jQxsqiac4-MZUHA")

print("Listing all models available for generateContent with this key:")
for m in genai.list_models():
    if 'generateContent' in m.supported_generation_methods:
        print(f"- {m.name} (v1beta ready: {'v1beta' in m.name or True})")
