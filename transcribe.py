import os
import sys
import subprocess
import tempfile
import json
from pathlib import Path

# Robust transcription + sentiment pipeline
# 1) Extract audio via ffmpeg (requires ffmpeg on PATH)
# 2) Try OpenAI speech-to-text if OPENAI_API_KEY present
# 3) Fallback to local whisper package if available
# 4) For sentiment: try OpenAI chat if available, otherwise simple rule-based


def extract_audio(video_path: str, out_path: str) -> None:
    cmd = [
        "ffmpeg", "-y", "-i", video_path,
        "-ac", "1", "-ar", "16000", "-vn", out_path
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def transcribe_with_openai(audio_path: str) -> str:
    try:
        import openai
    except Exception:
        raise RuntimeError("openai package not installed")
    key = os.getenv("OPENAI_API_KEY")
    if not key:
        raise RuntimeError("OPENAI_API_KEY not set")
    openai.api_key = key
    with open(audio_path, "rb") as f:
        # Uses OpenAI's audio transcription (whisper-1)
        resp = openai.Audio.transcribe("whisper-1", f)
    return resp.get("text", "")


def transcribe_with_whisper(audio_path: str) -> str:
    try:
        import whisper
    except Exception:
        raise RuntimeError("whisper package not installed")
    model = whisper.load_model(os.getenv("WHISPER_MODEL", "small"))
    result = model.transcribe(audio_path)
    return result.get("text", "")


def simple_sentiment(text: str) -> dict:
    # Very small heuristic fallback
    text_l = text.lower()
    positives = ["good", "happy", "love", "great", "awesome", "nice", "positive", "amazing", "fun"]
    negatives = ["bad", "sad", "hate", "angry", "terrible", "awful", "negative", "upset", "depress"]
    p = sum(text_l.count(w) for w in positives)
    n = sum(text_l.count(w) for w in negatives)
    if p > n:
        sentiment = "Positive"
    elif n > p:
        sentiment = "Negative"
    else:
        sentiment = "Neutral"
    reason = f"{p} positive signals, {n} negative signals"
    return {"sentiment": sentiment, "reason": reason}


def analyze_sentiment_with_openai(text: str) -> dict:
    try:
        import openai
    except Exception:
        raise RuntimeError("openai package not installed")
    key = os.getenv("OPENAI_API_KEY")
    if not key:
        raise RuntimeError("OPENAI_API_KEY not set")
    openai.api_key = key
    prompt = (
        "You are a concise sentiment classifier.\n"
        "Classify the following transcript as Positive, Negative, or Neutral and give a one-sentence reason.\n\n"
        f"Transcript:\n" + text + "\n\n"
        "Respond in JSON: {\"sentiment\": <label>, \"reason\": <short reason>}"
    )
    resp = openai.ChatCompletion.create(
        model=os.getenv("OPENAI_CHAT_MODEL", "gpt-3.5-turbo"),
        messages=[{"role":"user","content":prompt}],
        max_tokens=200,
        temperature=0,
    )
    ans = resp.choices[0].message.content.strip()
    # Try to parse JSON from model response
    try:
        return json.loads(ans)
    except Exception:
        # fallback: simple parse
        # look for first line label
        label = "Neutral"
        if "positive" in ans.lower():
            label = "Positive"
        elif "negative" in ans.lower():
            label = "Negative"
        return {"sentiment": label, "reason": ans}


def analyze_video(video_path: str) -> dict:
    tmpdir = tempfile.mkdtemp(prefix="transcribe_")
    audio_path = os.path.join(tmpdir, "audio.wav")
    try:
        print(f"Extracting audio to {audio_path}...")
        extract_audio(video_path, audio_path)
    except subprocess.CalledProcessError as e:
        return {"success": False, "error": f"ffmpeg failed: {e}"}

    transcript = ""
    # Try OpenAI transcription first (fast if API available)
    if os.getenv("OPENAI_API_KEY"):
        try:
            print("Transcribing with OpenAI...")
            transcript = transcribe_with_openai(audio_path)
        except Exception as e:
            print(f"OpenAI transcription failed: {e}")

    if not transcript:
        try:
            print("Transcribing with local whisper...")
            transcript = transcribe_with_whisper(audio_path)
        except Exception as e:
            print(f"Local whisper failed: {e}")

    if not transcript:
        return {"success": False, "error": "No transcription method succeeded. Install OpenAI key or whisper package."}

    # Sentiment
    sentiment = None
    if os.getenv("OPENAI_API_KEY"):
        try:
            print("Analyzing sentiment with OpenAI...")
            sentiment = analyze_sentiment_with_openai(transcript)
        except Exception as e:
            print(f"OpenAI sentiment failed: {e}")

    if not sentiment:
        sentiment = simple_sentiment(transcript)

    return {
        "success": True,
        "transcript": transcript,
        "sentiment": sentiment
    }


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python transcribe.py <video_path>")
        sys.exit(1)
    video = sys.argv[1]
    res = analyze_video(video)
    print(json.dumps(res, ensure_ascii=False, indent=2))
