import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, X, Edit2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";

interface Tag {
  id: string;
  name: string;
  color: string;
}

interface TagsManagerProps {
  onTagSelect?: (tagId: string) => void;
  selectedTagId?: string | null;
}

export function TagsManager({ onTagSelect, selectedTagId }: TagsManagerProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const [newTagColor, setNewTagColor] = useState("#1a7f1f");
  const [editingId, setEditingId] = useState<string | null>(null);
  const { toast } = useToast();

  const { data: tags = [] } = useQuery<Tag[]>({
    queryKey: ["/api/tags"],
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("POST", "/api/tags", {
        name: newTagName,
        color: newTagColor,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tags"] });
      setNewTagName("");
      setNewTagColor("#1a7f1f");
      setDialogOpen(false);
      toast({ title: "Тег создан" });
    },
    onError: (error: any) => {
      toast({ title: "Ошибка", description: error.message, variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (tagId: string) => {
      return apiRequest("PUT", `/api/tags/${tagId}`, {
        name: newTagName,
        color: newTagColor,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tags"] });
      setNewTagName("");
      setNewTagColor("#1a7f1f");
      setEditingId(null);
      setDialogOpen(false);
      toast({ title: "Тег обновлен" });
    },
    onError: (error: any) => {
      toast({ title: "Ошибка", description: error.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (tagId: string) => {
      return apiRequest("DELETE", `/api/tags/${tagId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tags"] });
      toast({ title: "Тег удален" });
    },
    onError: (error: any) => {
      toast({ title: "Ошибка", description: error.message, variant: "destructive" });
    },
  });

  const handleCreate = () => {
    if (!newTagName.trim()) {
      toast({ title: "Ошибка", description: "Введите название тега", variant: "destructive" });
      return;
    }
    createMutation.mutate();
  };

  const handleEdit = (tag: Tag) => {
    setEditingId(tag.id);
    setNewTagName(tag.name);
    setNewTagColor(tag.color);
    setDialogOpen(true);
  };

  const handleUpdate = () => {
    if (!newTagName.trim() || !editingId) return;
    updateMutation.mutate(editingId);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setEditingId(null);
            setNewTagName("");
            setNewTagColor("#1a7f1f");
            setDialogOpen(true);
          }}
        >
          <Plus className="w-3 h-3 mr-1" />
          Новый тег
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {tags.map((tag) => (
          <div key={tag.id} className="relative group">
            <Badge
              onClick={() => onTagSelect?.(tag.id)}
              className="cursor-pointer"
              style={{
                backgroundColor: tag.color,
                color: tag.color === "#ffffff" ? "#000" : "#fff",
              }}
              data-testid={`tag-${tag.id}`}
            >
              {tag.name}
            </Badge>
            {selectedTagId === tag.id && (
              <div className="absolute inset-0 ring-2 ring-offset-1 ring-foreground rounded pointer-events-none" />
            )}
            <div className="absolute -top-2 -right-2 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
              <button
                onClick={() => handleEdit(tag)}
                className="bg-primary text-primary-foreground rounded-full p-1 hover:bg-primary/90"
                data-testid={`button-edit-tag-${tag.id}`}
              >
                <Edit2 className="w-2 h-2" />
              </button>
              <button
                onClick={() => deleteMutation.mutate(tag.id)}
                className="bg-destructive text-destructive-foreground rounded-full p-1 hover:bg-destructive/90"
                data-testid={`button-delete-tag-${tag.id}`}
              >
                <X className="w-2 h-2" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? "Редактировать тег" : "Создать тег"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">Название</label>
              <Input
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                placeholder="Название тега"
                data-testid="input-tag-name"
              />
            </div>
            <div>
              <label className="text-sm font-medium">Цвет</label>
              <div className="flex gap-2">
                <input
                  type="color"
                  value={newTagColor}
                  onChange={(e) => setNewTagColor(e.target.value)}
                  className="w-12 h-9 rounded cursor-pointer"
                  data-testid="input-tag-color"
                />
                <Input value={newTagColor} onChange={(e) => setNewTagColor(e.target.value)} readOnly className="flex-1" />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Отмена
            </Button>
            <Button
              onClick={editingId ? handleUpdate : handleCreate}
              disabled={createMutation.isPending || updateMutation.isPending}
            >
              {editingId ? "Обновить" : "Создать"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
