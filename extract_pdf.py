import sys
import subprocess
import os


def extract_pdf():
    try:
        import PyPDF2
    except ImportError:
        subprocess.check_call(
            [sys.executable, "-m", "pip", "install", "PyPDF2", "--quiet"]
        )
        import PyPDF2

    pdf_path = r"d:\Work\FYP\order-automation\FYP-Documentation.pdf"
    out_path = r"d:\Work\FYP\order-automation\pdf_text.txt"

    if not os.path.exists(pdf_path):
        print(f"File not found: {pdf_path}")
        return

    text = ""
    try:
        with open(pdf_path, "rb") as file:
            reader = PyPDF2.PdfReader(file)
            for page in reader.pages:
                extracted = page.extract_text()
                if extracted:
                    text += extracted + "\n"

        with open(out_path, "w", encoding="utf-8") as out:
            out.write(text)
        print("SUCCESS")
    except Exception as e:
        print(f"ERROR: {e}")


if __name__ == "__main__":
    extract_pdf()
