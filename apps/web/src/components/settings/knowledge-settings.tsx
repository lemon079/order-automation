'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import {
    Card, CardHeader, CardTitle, CardContent, CardDescription, Label, Input, Button, toast,
} from '@repo/ui';
import { MessagesSquare, Loader2, Plus, Trash2, Pencil } from 'lucide-react';
import {
    getBusinessKnowledge,
    upsertBusinessKnowledge,
    deleteBusinessKnowledge,
    type KnowledgeItem,
} from '@/app/actions/knowledge';
import type { getBusinessSettings } from '@/app/actions/settings';

const SUGGESTIONS: { label: string; question: string }[] = [
    { label: 'Delivery timings', question: 'What are your delivery hours?' },
    { label: 'Delivery areas', question: 'Which areas do you deliver to?' },
    { label: 'Delivery charges', question: 'What are your delivery charges?' },
    { label: 'Off days', question: 'Which days are you closed?' },
    { label: 'Returns & refunds', question: 'What is your return and refund policy?' },
    { label: 'Minimum order', question: 'Is there a minimum order amount?' },
];

type BusinessSettingsData = Awaited<ReturnType<typeof getBusinessSettings>>;

export function KnowledgeSettings({
    orgId,
    businessId,
    initialItems,
}: {
    orgId: string;
    businessId: string;
    initialItems?: KnowledgeItem[];
    initialSettings?: BusinessSettingsData;
}) {
    const hasInitial = initialItems !== undefined;
    const [items, setItems] = useState<KnowledgeItem[]>(initialItems ?? []);
    const [loading, setLoading] = useState(!hasInitial);
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');
    const answerRef = useRef<HTMLTextAreaElement>(null);

    const refresh = useCallback(async () => {
        try {
            setItems(await getBusinessKnowledge(orgId, businessId));
        } catch (err) {
            console.error('Failed to refresh business knowledge:', err);
        }
    }, [orgId, businessId]);

    useEffect(() => {
        if (hasInitial || !orgId || !businessId) return;
        let active = true;
        void (async () => {
            setLoading(true);
            try {
                const data = await getBusinessKnowledge(orgId, businessId);
                if (active) setItems(data);
            } catch {
                // Leave list empty on error.
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => { active = false; };
    }, [hasInitial, orgId, businessId]);

    const resetForm = () => { setEditingId(null); setTitle(''); setContent(''); };

    const applySuggestion = (question: string) => {
        setTitle(question);
        answerRef.current?.focus();
    };

    const handleSave = async () => {
        if (!content.trim()) { toast.error('Please add an answer first.'); return; }
        setSaving(true);
        try {
            const res = await upsertBusinessKnowledge(orgId, businessId, {
                id: editingId ?? undefined, title, content,
            });
            if (res.ok) {
                if (res.indexed === false) {
                    toast.success('Saved with keyword search (semantic indexing unavailable right now).');
                } else {
                    toast.success(editingId ? 'Answer updated.' : 'Question added.');
                }
                resetForm();
                await refresh();
            } else {
                toast.error(res.message || 'Failed to save.');
            }
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to save.');
        } finally {
            setSaving(false);
        }
    };

    const handleEdit = (item: KnowledgeItem) => {
        setEditingId(item.id);
        setTitle(item.title ?? '');
        setContent(item.content);
    };

    const handleDelete = async (id: string) => {
        setDeletingId(id);
        try {
            const res = await deleteBusinessKnowledge(orgId, businessId, id);
            if (res.ok) {
                toast.success('Question removed.');
                if (editingId === id) resetForm();
                await refresh();
            } else {
                toast.error(res.message || 'Failed to delete.');
            }
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to delete.');
        } finally {
            setDeletingId(null);
        }
    };

    if (loading) {
        return (
            <Card className="flex min-h-[280px] items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </Card>
        );
    }

    return (
        <Card>
            <CardHeader>
                <div className="flex items-center gap-2">
                    <MessagesSquare className="h-5 w-5" />
                    <CardTitle>Common Customer Questions</CardTitle>
                </div>
                <CardDescription>
                    Add FAQs, delivery hours, areas, and store policies in English or Roman Urdu.
                    The WhatsApp assistant searches these entries when answering customer questions.
                    Payment and support numbers are managed in Business Settings above.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                <div className="space-y-4 rounded-lg border p-4">
                    <div className="space-y-2">
                        <p className="text-xs font-medium text-muted-foreground">
                            Starter questions
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {SUGGESTIONS.map((s) => (
                                <button
                                    key={s.label}
                                    type="button"
                                    onClick={() => applySuggestion(s.question)}
                                    disabled={saving}
                                    className="rounded-full border px-3 py-1 text-xs transition hover:bg-muted disabled:opacity-50"
                                >
                                    {s.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="k-title">Question customers ask</Label>
                        <Input
                            id="k-title"
                            maxLength={200}
                            placeholder="e.g. What are your delivery hours?"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            disabled={saving}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="k-content">Your answer</Label>
                        <textarea
                            id="k-content"
                            ref={answerRef}
                            maxLength={4000}
                            className="w-full min-h-[140px] resize-none rounded-md border px-3 py-2 text-sm"
                            placeholder="e.g. Hum subah 9 baje se raat 11 baje tak delivery karte hain, 5km ke andar."
                            value={content}
                            onChange={(e) => setContent(e.target.value)}
                            disabled={saving}
                        />
                    </div>
                    <div className="flex gap-2">
                        <Button onClick={handleSave} disabled={saving || !content.trim()}>
                            {saving
                                ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving...</>
                                : editingId
                                    ? 'Save changes'
                                    : <><Plus className="mr-1.5 h-4 w-4" /> Add question</>}
                        </Button>
                        {editingId && (
                            <Button variant="outline" onClick={resetForm} disabled={saving}>Cancel</Button>
                        )}
                    </div>
                </div>

                {items.length === 0 ? (
                    <div className="py-6 text-center text-sm text-muted-foreground">
                        No questions added yet. Pick a starter above or write your own.
                    </div>
                ) : (
                    <div
                        data-testid="knowledge-list"
                        className={`space-y-3 ${items.length > 2 ? 'max-h-64 overflow-y-auto pr-1' : ''}`}
                    >
                        {items.map((item) => (
                            <div key={item.id} className="flex items-start justify-between gap-4 rounded-lg border p-3">
                                <div className="min-w-0">
                                    {item.title && <div className="text-sm font-semibold">{item.title}</div>}
                                    <div className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
                                        {item.content}
                                    </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`Edit ${item.title || 'question'}`}
                                        onClick={() => handleEdit(item)}
                                        disabled={deletingId === item.id || saving}
                                    >
                                        <Pencil className="h-4 w-4" />
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`Delete ${item.title || 'question'}`}
                                        className="text-destructive hover:text-destructive"
                                        onClick={() => handleDelete(item.id)}
                                        disabled={deletingId === item.id || saving}
                                    >
                                        {deletingId === item.id ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                            <Trash2 className="h-4 w-4" />
                                        )}
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
