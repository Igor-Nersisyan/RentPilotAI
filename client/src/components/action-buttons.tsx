import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Upload, Mic, MessageSquare } from "lucide-react";
import { TextInputDialog } from "./text-input-dialog";
import { VoiceInputDialog } from "./voice-input-dialog";
import { FileUploadDialog } from "./file-upload-dialog";

export function ActionButtons() {
  const [textDialogOpen, setTextDialogOpen] = useState(false);
  const [voiceDialogOpen, setVoiceDialogOpen] = useState(false);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);

  return (
    <>
      <div className="flex flex-wrap items-center justify-center gap-4">
        <Button
          size="lg"
          className="gap-2 bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-700 text-white shadow-lg transition-all-smooth hover:shadow-xl hover-elevate animate-fade-in-up"
          style={{ animationDelay: "0ms" }}
          onClick={() => setUploadDialogOpen(true)}
          data-testid="button-upload-file"
        >
          <Upload className="h-5 w-5" />
          Загрузить файл
        </Button>
        <Button
          size="lg"
          variant="outline"
          className="gap-2 transition-all-smooth hover:bg-muted/60 animate-fade-in-up"
          style={{ animationDelay: "50ms" }}
          onClick={() => setVoiceDialogOpen(true)}
          data-testid="button-voice-input"
        >
          <Mic className="h-5 w-5" />
          Голосовой ввод
        </Button>
        <Button
          size="lg"
          variant="outline"
          className="gap-2 transition-all-smooth hover:bg-muted/60 animate-fade-in-up"
          style={{ animationDelay: "100ms" }}
          onClick={() => setTextDialogOpen(true)}
          data-testid="button-text-input"
        >
          <MessageSquare className="h-5 w-5" />
          Текстовый ввод
        </Button>
      </div>

      <TextInputDialog open={textDialogOpen} onOpenChange={setTextDialogOpen} />
      <VoiceInputDialog open={voiceDialogOpen} onOpenChange={setVoiceDialogOpen} />
      <FileUploadDialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen} />
    </>
  );
}
