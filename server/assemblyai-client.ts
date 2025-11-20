import pRetry from "p-retry";

const ASSEMBLYAI_API_KEY = process.env.ASSEMBLYAI_API_KEY;

if (!ASSEMBLYAI_API_KEY) {
  console.warn("⚠️  ASSEMBLYAI_API_KEY не установлен. Голосовая транскрипция не будет работать.");
}

interface TranscriptionResponse {
  id: string;
  status: "queued" | "processing" | "completed" | "error";
  text?: string;
  error?: string;
}

/**
 * Загружает аудиофайл в AssemblyAI и возвращает upload URL
 */
async function uploadAudio(audioBuffer: Buffer): Promise<string> {
  if (!ASSEMBLYAI_API_KEY) {
    throw new Error("ASSEMBLYAI_API_KEY не настроен");
  }

  const response = await fetch("https://api.assemblyai.com/v2/upload", {
    method: "POST",
    headers: {
      Authorization: ASSEMBLYAI_API_KEY,
      "Content-Type": "application/octet-stream",
    },
    body: audioBuffer,
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Не удалось загрузить аудио: ${error}`);
  }

  const data = await response.json();
  return data.upload_url;
}

/**
 * Создает задачу транскрипции в AssemblyAI
 */
async function createTranscription(audioUrl: string, language?: string): Promise<string> {
  if (!ASSEMBLYAI_API_KEY) {
    throw new Error("ASSEMBLYAI_API_KEY не настроен");
  }

  const response = await fetch("https://api.assemblyai.com/v2/transcript", {
    method: "POST",
    headers: {
      Authorization: ASSEMBLYAI_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      audio_url: audioUrl,
      language_code: language || "ru", // По умолчанию русский
      punctuate: true,
      format_text: true,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Не удалось создать транскрипцию: ${error}`);
  }

  const data = await response.json();
  return data.id;
}

/**
 * Получает результат транскрипции
 */
async function getTranscription(transcriptionId: string): Promise<TranscriptionResponse> {
  if (!ASSEMBLYAI_API_KEY) {
    throw new Error("ASSEMBLYAI_API_KEY не настроен");
  }

  const response = await fetch(`https://api.assemblyai.com/v2/transcript/${transcriptionId}`, {
    headers: {
      Authorization: ASSEMBLYAI_API_KEY,
    },
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Не удалось получить транскрипцию: ${error}`);
  }

  return await response.json();
}

/**
 * Ждет завершения транскрипции с polling
 */
async function waitForTranscription(transcriptionId: string, maxWaitMs = 90000): Promise<string> {
  const startTime = Date.now();
  const pollInterval = 2000; // 2 секунды - меньше нагрузки на API
  let attempts = 0;

  while (Date.now() - startTime < maxWaitMs) {
    attempts++;
    const elapsed = Date.now() - startTime;
    console.log(`[AssemblyAI] Попытка ${attempts}, прошло: ${(elapsed / 1000).toFixed(1)}с`);

    const result = await getTranscription(transcriptionId);
    console.log(`[AssemblyAI] Статус: ${result.status}`);

    if (result.status === "completed") {
      console.log(`[AssemblyAI] ✅ Завершено за ${attempts} попыток (${(elapsed / 1000).toFixed(1)}с)`);
      // Обновленный код для обработки пустого результата
      const transcribedText = result.text || '';
      console.log('✅ Транскрипция завершена:', transcribedText ? transcribedText.substring(0, 100) : '(пустой результат)');

      if (!transcribedText || transcribedText.trim().length === 0) {
        console.warn('⚠️ AssemblyAI вернул пустую транскрипцию. Проверьте качество аудио.');
      }

      return transcribedText;
    }

    if (result.status === "error") {
      console.error(`[AssemblyAI] ❌ Ошибка:`, result.error);
      throw new Error(result.error || "Ошибка транскрипции");
    }

    // Ждем перед следующей проверкой
    await new Promise((resolve) => setTimeout(resolve, pollInterval));
  }

  console.error(`[AssemblyAI] ⏱️ Таймаут после ${attempts} попыток (${(maxWaitMs / 1000).toFixed(1)}с)`);
  throw new Error("Превышено время ожидания транскрипции. Попробуйте записать более короткое сообщение.");
}

/**
 * Главная функция: транскрибирует аудио в текст
 */
export async function transcribeAudio(audioBuffer: Buffer, language?: string): Promise<string> {
  return await pRetry(
    async () => {
      console.log("🎤 Начало транскрипции аудио через AssemblyAI...");

      // 1. Загружаем аудио
      const audioUrl = await uploadAudio(audioBuffer);
      console.log("✅ Аудио загружено:", audioUrl);

      // 2. Создаем задачу транскрипции
      const transcriptionId = await createTranscription(audioUrl, language);
      console.log("✅ Транскрипция создана:", transcriptionId);

      // 3. Ждем результата
      const transcribedText = await waitForTranscription(transcriptionId);
      // Этот console.log уже не нужен, так как он продублирован в waitForTranscription
      // console.log("✅ Транскрипция завершена:", transcribedText.substring(0, 100) + "...");

      return transcribedText;
    },
    {
      retries: 3,
      onFailedAttempt: (error) => {
        console.log(
          `⚠️  AssemblyAI попытка ${error.attemptNumber} не удалась. Осталось попыток: ${error.retriesLeft}`,
        );
      },
    },
  );
}