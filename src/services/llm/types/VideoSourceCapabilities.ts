import type { VideoSourceCapabilities } from './VideoTypes';

/** Evidence snapshot 2026-12-11. Refresh with scripts/check-video-model-capabilities.mjs.
 * Transport: https://openrouter.ai/docs/api_reference/videos#reference-urls
 * Tasks/prices: https://openrouter.ai/api/v1/videos/models
 * Input/timing limits: provider pages named in limitSource. Null/absent is unknown.
 */
export const OPENROUTER_VIDEO_SOURCE_CAPABILITIES: Readonly<Record<string, VideoSourceCapabilities>> = {
  "google/gemini-omni-1.2-flash": {
    "tasks": [
      "generate",
      "edit",
      "extend"
    ],
    "transports": [
      "https",
      "data-url"
    ],
    "maxReferenceImages": 6,
    "frameImages": [
      "first_frame",
      "last_frame"
    ],
    "seed": true,
    "editDuration": "required",
    "limitSource": "Google Omni guide (https://aistudio.google.com/docs/omni), read 2026-12-11: <=6 reference images and <=15s source; task duration required by OpenRouter editing guide; gateway behavior unverified",
    "maxEditSeconds": 15,
    "maxGenerateSourceSeconds": 3,
    "warnEditAboveSeconds": 10,
    "advertisedFrameRate": 24,
    "maxExtendSeconds": 10,
    "maxExtendedTotalSeconds": 30,
    "sourceImageTasks": [
      "generate",
      "edit"
    ],
    "lastFrameRequiresFirst": true,
    "maxInterpolationSeconds": 10,
    "pricing": {
      "duration_seconds_with_audio_360p": "0.023172",
      "duration_seconds_with_audio_720p": "0.069504",
      "duration_seconds_with_audio": "0.104256",
      "duration_seconds_with_audio_4k": "0.208512"
    }
  },
  "alibaba/happywan": {
    "tasks": [
      "generate",
      "edit",
      "extend"
    ],
    "transports": [
      "https"
    ],
    "maxReferenceImages": 50,
    "frameImages": [
      "first_frame",
      "last_frame"
    ],
    "seed": true,
    "editDuration": "omit",
    "editDefaultResolution": "1080p",
    "maxSeconds": 45,
    "sourceImageTasks": ["generate", "edit"],
    "taskOutputControls": {
      "edit": { "parameters": ["resolution", "generate_audio"], "source": "Alibaba HappyWan API, edit example and parameters: https://www.alibabacloud.com/help/en/model-studio/happywan-video-generation-api-reference, read 2026-12-11; resolution optional, duration=-1, ratio=adaptive" },
      "extend": { "parameters": ["resolution", "duration", "generate_audio"], "source": "Alibaba HappyWan API, extension example and parameters: https://www.alibabacloud.com/help/en/model-studio/happywan-video-generation-api-reference, read 2026-12-11; duration controls extension, ratio=adaptive" }
    },
    "limitSource": "Alibaba HappyWan API: https://www.alibabacloud.com/help/en/model-studio/happywan-video-generation-api-reference, read 2026-12-11; source up to 45s; edit follows source duration (may be ~0.2s shorter); gateway acceptance unverified",
    "advertisedFrameRate": 24,
    "pricing": {
      "duration_seconds_480p": "0.05",
      "duration_seconds_720p": "0.1",
      "duration_seconds_1080p": "0.2",
      "input_video_seconds_480p": "0.05",
      "input_video_seconds_720p": "0.1",
      "input_video_seconds_1080p": "0.2"
    }
  },
  "alibaba/happywan-prime": {
    "tasks": [
      "generate",
      "edit",
      "extend"
    ],
    "transports": [
      "https"
    ],
    "maxReferenceImages": 50,
    "frameImages": [
      "first_frame",
      "last_frame"
    ],
    "seed": true,
    "editDuration": "omit",
    "editDefaultResolution": "1080p",
    "maxSeconds": 45,
    "sourceImageTasks": ["generate", "edit"],
    "taskOutputControls": {
      "edit": { "parameters": ["resolution", "generate_audio"], "source": "Alibaba HappyWan API, edit example and parameters: https://www.alibabacloud.com/help/en/model-studio/happywan-video-generation-api-reference, read 2026-12-11; resolution optional, duration=-1, ratio=adaptive" },
      "extend": { "parameters": ["resolution", "duration", "generate_audio"], "source": "Alibaba HappyWan API, extension example and parameters: https://www.alibabacloud.com/help/en/model-studio/happywan-video-generation-api-reference, read 2026-12-11; duration controls extension, ratio=adaptive" }
    },
    "limitSource": "Alibaba HappyWan API: https://www.alibabacloud.com/help/en/model-studio/happywan-video-generation-api-reference, read 2026-12-11; source up to 45s; edit follows source duration (may be ~0.2s shorter); gateway acceptance unverified",
    "advertisedFrameRate": 24,
    "pricing": {
      "duration_seconds_480p": "0.068",
      "duration_seconds_720p": "0.14",
      "duration_seconds_1080p": "0.28",
      "input_video_seconds_480p": "0.0408",
      "input_video_seconds_720p": "0.084",
      "input_video_seconds_1080p": "0.168"
    }
  },
  "google/gemini-omni-1.1-flash": {
    "tasks": [
      "generate",
      "edit",
      "extend"
    ],
    "transports": [
      "https",
      "data-url"
    ],
    "maxReferenceImages": 6,
    "frameImages": [
      "first_frame",
      "last_frame"
    ],
    "seed": true,
    "editDuration": "required",
    "limitSource": "Google Omni guide (https://aistudio.google.com/docs/omni), read 2026-12-11: <=6 reference images and <=15s source; task duration required by OpenRouter editing guide; gateway behavior unverified",
    "maxEditSeconds": 15,
    "maxGenerateSourceSeconds": 3,
    "warnEditAboveSeconds": 10,
    "advertisedFrameRate": 24,
    "maxExtendSeconds": 10,
    "maxExtendedTotalSeconds": 30,
    "sourceImageTasks": [
      "generate",
      "edit"
    ],
    "lastFrameRequiresFirst": true,
    "maxInterpolationSeconds": 10,
    "pricing": {
      "duration_seconds_with_audio_360p": "0.023172",
      "duration_seconds_with_audio_720p": "0.069504",
      "duration_seconds_with_audio": "0.104256",
      "duration_seconds_with_audio_4k": "0.208512"
    }
  },
  "x-ai/grok-imagine-video": {
    "tasks": [
      "generate",
      "edit",
      "extend"
    ],
    "transports": [
      "https"
    ],
    "maxReferenceImages": 0,
    "frameImages": ["first_frame"],
    "seed": false,
    "editDuration": "omit",
    "limitSource": "OpenRouter video models listing and video guide, read 2026-12-11",
    "maxEditSeconds": 8.7,
    "followsSource": true,
    "advertisedFrameRate": 24,
    "pricing": {
      "cents_per_video_output_second_480p": "5",
      "cents_per_video_output_second_720p": "7",
      "cents_per_image_input": "0.2"
    }
  },
  "black-forest-labs/flux-video-edit": {
    "tasks": [
      "edit"
    ],
    "transports": [
      "https"
    ],
    "maxReferenceImages": 0,
    "frameImages": [],
    "seed": false,
    "editDuration": "omit",
    "limitSource": "OpenRouter video models listing and video guide, read 2026-12-11",
    "maxBytes": 52428800,
    "maxSeconds": 15,
    "followsSource": true,
    "pricing": {
      "cents_per_second_output": "3"
    }
  }
};
