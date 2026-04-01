import os
import io
import tempfile
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import google.generativeai as genai

# Serve frontend files from the same directory as app.py
app = Flask(__name__, static_folder='.', static_url_path='')
CORS(app)

# User's API Key
API_KEY = "AIzaSyDu3qv66T_SCm4axlt9jQxsqiac4-MZUHA"
genai.configure(api_key=API_KEY)
model = genai.GenerativeModel('gemini-2.5-flash-lite')


@app.route('/')
def serve_index():
    """Serve the frontend index.html at the root URL."""
    return send_from_directory('.', 'index.html')

# In-memory storage for PDF context
pdf_context = ""
pdf_filename = ""

# In-memory conversation history
# Each entry: {"role": "user" | "model", "parts": ["text"]}
chat_history = []

def extract_text_from_pdf(file_bytes):
    """Try multiple methods to extract text from PDF."""
    text = ""
    
    # Method 1: Try pymupdf (fitz) - most robust
    try:
        import fitz  # pymupdf
        doc = fitz.open(stream=file_bytes, filetype="pdf")
        for i, page in enumerate(doc):
            page_text = page.get_text()
            text += page_text
            print(f"  [fitz] Page {i+1}: {len(page_text)} chars")
        doc.close()
        if text.strip():
            print(f"  [fitz] Total extracted: {len(text)} chars")
            return text
    except ImportError:
        print("  [fitz] pymupdf not installed, falling back to PyPDF2")
    except Exception as e:
        print(f"  [fitz] Error: {e}")
    
    # Method 2: Try PyPDF2
    try:
        import PyPDF2
        pdf_stream = io.BytesIO(file_bytes)
        reader = PyPDF2.PdfReader(pdf_stream)
        text = ""
        for i, page in enumerate(reader.pages):
            page_text = page.extract_text() or ""
            text += page_text
            print(f"  [PyPDF2] Page {i+1}: {len(page_text)} chars")
        if text.strip():
            print(f"  [PyPDF2] Total extracted: {len(text)} chars")
            return text
    except Exception as e:
        print(f"  [PyPDF2] Error: {e}")
    
    return text

@app.route('/upload', methods=['POST'])
def upload_pdf():
    global pdf_context, pdf_filename
    if 'file' not in request.files:
        return jsonify({"error": "No file part"}), 400
    
    file = request.files['file']
    if file.filename == '':
        return jsonify({"error": "No selected file"}), 400
    
    if file and file.filename.lower().endswith('.pdf'):
        try:
            file_bytes = file.read()
            print(f"\n=== PDF UPLOAD ===")
            print(f"Filename: {file.filename}")
            print(f"File size: {len(file_bytes)} bytes")
            
            text = extract_text_from_pdf(file_bytes)
            
            if not text.strip():
                print("WARNING: No text extracted from PDF!")
                return jsonify({
                    "error": "Could not extract text from this PDF. It may be scanned/image-based.",
                    "success": False
                }), 400
            
            pdf_context = text
            pdf_filename = file.filename
            
            # Count pages
            page_count = 0
            try:
                import fitz
                doc = fitz.open(stream=file_bytes, filetype="pdf")
                page_count = len(doc)
                doc.close()
            except:
                import PyPDF2
                reader = PyPDF2.PdfReader(io.BytesIO(file_bytes))
                page_count = len(reader.pages)
            
            print(f"Pages: {page_count}")
            print(f"First 300 chars: {text[:300]}")
            print(f"==================\n")
            
            return jsonify({
                "success": True, 
                "char_count": len(text),
                "page_count": page_count,
                "filename": file.filename,
                "preview": text[:300]
            })
        except Exception as e:
            print(f"PDF ERROR: {e}")
            return jsonify({"error": str(e)}), 500
    
    return jsonify({"error": "Invalid file type. Please upload a PDF."}), 400

@app.route('/chat', methods=['POST'])
def chat():
    global pdf_context, chat_history
    data = request.json
    user_message = data.get('message', '')
    
    if not user_message:
        return jsonify({"error": "Empty message"}), 400
    
    has_pdf = bool(pdf_context.strip())
    print(f"\n=== CHAT ===")
    print(f"Message: {user_message}")
    print(f"PDF loaded: {has_pdf} ({len(pdf_context)} chars)")
    print(f"History length: {len(chat_history)} messages")
    
    # Build the current user prompt
    if has_pdf:
        context = pdf_context[:30000]
        current_prompt = f"""You are an AI assistant analyzing a PDF document. Use ONLY the following document content to answer the user's question. If the answer is not in the document, say so.

--- START OF DOCUMENT ---
{context}
--- END OF DOCUMENT ---

User's Question: {user_message}

Provide a detailed answer based on the document content above."""
    else:
        current_prompt = user_message
    
    print(f"Prompt length: {len(current_prompt)} chars")
    print(f"============\n")
    
    try:
        # Start a chat session with existing history for memory
        chat_session = model.start_chat(history=chat_history)
        response = chat_session.send_message(current_prompt)
        
        # Save this exchange to history
        chat_history.append({"role": "user", "parts": [current_prompt]})
        chat_history.append({"role": "model", "parts": [response.text]})
        
        # Keep history manageable (last 50 messages = 25 exchanges)
        if len(chat_history) > 50:
            chat_history = chat_history[-50:]
        
        return jsonify({"response": response.text, "has_pdf_context": has_pdf})
    except Exception as e:
        print(f"GEMINI ERROR: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/status', methods=['GET'])
def status():
    return jsonify({
        "pdf_loaded": bool(pdf_context.strip()),
        "pdf_filename": pdf_filename,
        "char_count": len(pdf_context)
    })

@app.route('/clear', methods=['POST'])
def clear_context():
    global pdf_context, pdf_filename, chat_history
    pdf_context = ""
    pdf_filename = ""
    chat_history = []
    print("PDF context and chat history cleared.")
    return jsonify({"success": True})

if __name__ == '__main__':
    app.run(port=5000, debug=True)
