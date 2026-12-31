import React, { useState } from 'react';
import { apiRequest } from '../../lib/api';
import { previewNormalizeUrl } from '../../lib/urlUtils';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Dialog, Input, Select, Textarea } from '../ui/Primitives';

export function QuickCaptureModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const { push } = useToast();
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [resourceType, setResourceType] = useState('webpage');
  const [tags, setTags] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const preview = url.trim() ? previewNormalizeUrl(url) : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() && !url.trim()) return;
    setSaving(true);
    try {
      const created = await apiRequest<{ automation_executions?: number }>('/resources', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim() || preview?.domain || 'Untitled Resource',
          url: url.trim(),
          resource_type: resourceType,
          description: description.trim(),
          tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
        }),
      });
      const rulesNote =
        created.automation_executions && created.automation_executions > 0
          ? ` (${created.automation_executions} rule applied)`
          : '';
      push(`Captured resource${rulesNote}`, 'ok');
      setTitle('');
      setUrl('');
      setTags('');
      setDescription('');
      onSaved?.();
      onClose();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to save resource', 'err');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Quick Capture"
      description="Save a URL, bookmark, document, or note into the active workspace."
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-2">
            <label className="block text-xs font-medium text-ink-secondary mb-1">URL (optional for notes)</label>
            <Input
              placeholder="https://docs.python.org/3/library/..."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Type</label>
            <Select value={resourceType} onChange={(e) => setResourceType(e.target.value)} className="w-full">
              <option value="webpage">Webpage</option>
              <option value="bookmark">Bookmark</option>
              <option value="document">Document</option>
              <option value="note">Note</option>
            </Select>
          </div>
        </div>

        {preview && preview.domain !== 'invalid' && (
          <div className="text-[11px] font-mono bg-recessed border border-line-subtle rounded px-3 py-2 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-muted">Normalized URL:</span>
              <Badge tone="cobalt">{preview.category}</Badge>
            </div>
            <div className="text-ink-primary truncate">{preview.normalized}</div>
            {preview.strippedParams.length > 0 && (
              <div className="text-signal-ok">
                Stripped tracking params: {preview.strippedParams.join(', ')}
              </div>
            )}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-ink-secondary mb-1">Title</label>
          <Input
            placeholder="Descriptive title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required={!url.trim()}
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-ink-secondary mb-1">Tags (comma-separated)</label>
          <Input placeholder="fastapi, architecture, reference" value={tags} onChange={(e) => setTags(e.target.value)} />
        </div>

        <div>
          <label className="block text-xs font-medium text-ink-secondary mb-1">Context Note</label>
          <Textarea rows={2} placeholder="Why does this resource matter for your current work?" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save to Vault'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
