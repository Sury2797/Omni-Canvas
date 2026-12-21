import { pipeline, env } from "./speech/transformers.min.js";
env.allowLocalModels = false;
env.backends.onnx.wasm.wasmPaths = new URL(
  "./speech/",
  self.location.href,
).href;
env.backends.onnx.wasm.numThreads = 1;
self.onmessage = async ({ data }) => {
  try {
    const recognize = await pipeline(
      "automatic-speech-recognition",
      "Xenova/whisper-tiny",
      {
        revision: "5332fcc35e32a33b86612b9a57a89be7906102b1",
        dtype: "q8",
        device: "wasm",
        progress_callback: (event) => {
          if (event.status === "progress" && event.total > 1000000)
            self.postMessage({
              status:
                "Loading speech model · " +
                (event.file.includes("encoder") ? "encoder" : "decoder") +
                " " +
                Math.floor(event.progress) +
                "%",
            });
        },
      },
    );
    self.postMessage({ status: "Transcribing on this device…" });
    const result = await recognize(data.samples, {
      language: data.language,
      return_timestamps: true,
      chunk_length_s: 30,
      stride_length_s: 5,
      task: "transcribe",
    });
    self.postMessage({ chunks: result.chunks });
  } catch {
    self.postMessage({
      error:
        "Speech recognition unavailable. Check your connection and available memory, then try a shorter clip.",
    });
  }
};
