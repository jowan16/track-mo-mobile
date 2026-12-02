import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

const NVIDIA_OCR_URL =
  "https://ai.api.nvidia.com/v1/cv/nvidia/nemotron-ocr-v2";

const MAX_FILE_SIZE = 10 * 1024 * 1024;

export default {
  fetch: withSupabase(
    { auth: "user" },
    async (req, ctx) => {
      if (req.method !== "POST") {
        return Response.json(
          { error: "Method not allowed." },
          { status: 405 },
        );
      }

      const userId = ctx.userClaims?.id;

      if (!userId) {
        return Response.json(
          { error: "Authentication required." },
          { status: 401 },
        );
      }

      const apiKey = Deno.env.get("NVIDIA_API_KEY");

      if (!apiKey) {
        return Response.json(
          { error: "OCR service is not configured." },
          { status: 500 },
        );
      }

      let body: { path?: string };

      try {
        body = await req.json();
      } catch {
        return Response.json(
          { error: "Invalid JSON request." },
          { status: 400 },
        );
      }

      const path = body.path;

      if (
        typeof path !== "string" ||
        !path.startsWith(`${userId}/`) ||
        path.includes("..")
      ) {
        return Response.json(
          { error: "Invalid receipt path." },
          { status: 400 },
        );
      }

      // Download using the authenticated user's RLS permissions.
      const { data: file, error: downloadError } =
        await ctx.supabase.storage
          .from("receipts")
          .download(path);

      if (downloadError || !file) {
        return Response.json(
          { error: "Receipt not found or access denied." },
          { status: 404 },
        );
      }

      if (file.size > MAX_FILE_SIZE) {
        return Response.json(
          { error: "Receipt image exceeds the 10 MB limit." },
          { status: 413 },
        );
      }

      // Validate the actual file signature. MIME metadata and filename
      // extensions can be forged, so neither is trusted as proof of file type.
      const bytes = new Uint8Array(await file.arrayBuffer());
      const isJpeg =
        bytes.length >= 3 &&
        bytes[0] === 0xff &&
        bytes[1] === 0xd8 &&
        bytes[2] === 0xff;
      const isPng =
        bytes.length >= 8 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a;

      const detectedMimeType = isJpeg
        ? "image/jpeg"
        : isPng
          ? "image/png"
          : null;
      const declaredMimeType = file.type?.toLowerCase() || "";

      if (
        !detectedMimeType ||
        (declaredMimeType &&
          declaredMimeType !== "application/octet-stream" &&
          declaredMimeType !== detectedMimeType)
      ) {
        return Response.json(
          {
            error:
              "OCR supports genuine JPEG and PNG images only. Your receipt is still safely uploaded.",
          },
          { status: 415 },
        );
      }

      const mimeType = detectedMimeType;

      // Enforce a per-account OCR allowance before spending on the external provider.
      const { data: quotaRows, error: quotaError } = await ctx.supabase.rpc(
        "claim_receipt_ocr_request",
      );

      if (quotaError) {
        console.error("Unable to verify receipt OCR quota:", quotaError);
        return Response.json(
          { error: "Unable to verify OCR usage limits. Please try again." },
          { status: 503 },
        );
      }

      const quota = Array.isArray(quotaRows) ? quotaRows[0] : quotaRows;
      if (!quota?.allowed) {
        const retryAfter = Math.max(1, Number(quota?.retry_after_seconds || 3600));
        return Response.json(
          { error: "You have reached the receipt scanning limit. Please try again later." },
          {
            status: 429,
            headers: { "Retry-After": String(retryAfter) },
          },
        );
      }

      // Convert the verified image bytes into a base64 data URL.
      let binary = "";

      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(
          ...bytes.subarray(i, i + 0x8000),
        );
      }

      const base64 = btoa(binary);
      const imageDataUrl = `data:${mimeType};base64,${base64}`;

      let nvidiaResponse: Response;

      try {
        nvidiaResponse = await fetch(NVIDIA_OCR_URL, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            input: [
              {
                type: "image_url",
                url: imageDataUrl,
              },
            ],
            merge_levels: ["word"],
          }),
        });
      } catch {
        return Response.json(
          { error: "Unable to reach the OCR provider. Please try again." },
          { status: 502 },
        );
      }

      if (!nvidiaResponse.ok) {
        console.error(
          "NVIDIA OCR request failed with status:",
          nvidiaResponse.status,
        );

        return Response.json(
          { error: "The OCR provider could not process this receipt." },
          { status: 502 },
        );
      }

      let result: {
        model?: string;
        data?: Array<{
          text_detections?: Array<{
            text_prediction?: {
              text?: string;
              confidence?: number;
            };
            bounding_box?: unknown;
          }>;
        }>;
        usage?: unknown;
      };

      try {
        result = await nvidiaResponse.json();
      } catch {
        return Response.json(
          { error: "The OCR provider returned an invalid response." },
          { status: 502 },
        );
      }

      const detections =
        result.data?.[0]?.text_detections ?? [];

      // Keep receipt rows intact: word-level OCR detections are ordered
      // back into visual lines using their bounding-box coordinates.
      const words = detections
        .map((item, index) => {
          const points = (item.bounding_box as {
            points?: Array<{ x?: number; y?: number }>;
          } | undefined)?.points ?? [];
          const validPoints = points.filter(
            (point) => Number.isFinite(point.x) && Number.isFinite(point.y),
          );
          const text = item.text_prediction?.text?.trim() ?? "";
          if (!text) return null;
          if (validPoints.length === 0) {
            return { text, centerY: index, height: 0, left: index };
          }
          const ys = validPoints.map((point) => point.y as number);
          const xs = validPoints.map((point) => point.x as number);
          return {
            text,
            centerY: (Math.min(...ys) + Math.max(...ys)) / 2,
            height: Math.max(...ys) - Math.min(...ys),
            left: Math.min(...xs),
          };
        })
        .filter((word): word is NonNullable<typeof word> => word !== null)
        .sort((a, b) => a.centerY - b.centerY || a.left - b.left);

      const typicalHeight = words.length
        ? words.map((word) => word.height).sort((a, b) => a - b)[
            Math.floor(words.length / 2)
          ]
        : 0;
      const lineTolerance = Math.max(0.006, typicalHeight * 0.75);
      const lines: Array<{
        centerY: number;
        words: typeof words;
      }> = [];

      for (const word of words) {
        let line = lines.find(
          (candidate) =>
            Math.abs(candidate.centerY - word.centerY) <=
            Math.max(lineTolerance, word.height * 0.5),
        );
        if (!line) {
          line = { centerY: word.centerY, words: [] };
          lines.push(line);
        }
        line.words.push(word);
        line.centerY =
          line.words.reduce((sum, item) => sum + item.centerY, 0) /
          line.words.length;
      }

      const text = lines
        .sort((a, b) => a.centerY - b.centerY)
        .map((line) =>
          line.words
            .sort((a, b) => a.left - b.left)
            .map((word) => word.text)
            .join(" "),
        )
        .join("\n");

      return Response.json({
        success: true,
        model: result.model ?? "nvidia/nemotron-ocr-v2",
        text,
        detections,
        usage: result.usage ?? null,
      });
    },
  ),
};