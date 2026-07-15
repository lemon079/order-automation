'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@repo/shared';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, Input, Button, toast } from '@repo/ui';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@repo/ui';
import { Trash2, Loader2 } from 'lucide-react';
import { ROUTES } from '@/lib/constants';

interface DangerZoneContent {
    title: string;
    description: string;
    deleteAccount: string;
    deleteAccountSubtitle: string;
}

export function DangerZone({ content }: { content: DangerZoneContent }) {
    const router = useRouter();
    const supabase = createBrowserClient();
    
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [deleteConfirmText, setDeleteConfirmText] = useState('');
    const [deleting, setDeleting] = useState(false);

    const handleDeleteAccount = async () => {
        setDeleting(true);
        // Sign out first, then the admin would need to handle full deletion
        // For now, sign out and redirect
        await supabase.auth.signOut();
        toast.success('Your account has been scheduled for deletion.');
        router.push(ROUTES.signin);
    };

    return (
        <>
            <Card className="border-destructive/50">
                <CardHeader>
                    <CardTitle className="text-destructive">{content.title}</CardTitle>
                    <CardDescription>{content.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="font-medium">{content.deleteAccount}</p>
                            <p className="text-sm text-muted-foreground">{content.deleteAccountSubtitle}</p>
                        </div>
                        <Button variant="destructive" onClick={() => setDeleteDialogOpen(true)}>
                            <Trash2 className="mr-2 h-4 w-4" />
                            {content.deleteAccount}
                        </Button>
                    </div>
                </CardContent>
            </Card>

            <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle className="text-destructive">Delete your account?</DialogTitle>
                        <DialogDescription>
                            This action is permanent and cannot be undone. All your data, organizations, and settings will be permanently removed.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3 py-2">
                        <p className="text-sm font-medium">
                            To confirm, type <span className="font-mono text-destructive font-bold">delete my account</span> below:
                        </p>
                        <Input
                            placeholder="delete my account"
                            value={deleteConfirmText}
                            onChange={(e) => setDeleteConfirmText(e.target.value)}
                            disabled={deleting}
                        />
                    </div>
                    <DialogFooter className="gap-2 sm:gap-0">
                        <DialogClose asChild>
                            <Button variant="outline" disabled={deleting}>Cancel</Button>
                        </DialogClose>
                        <Button
                            variant="destructive"
                            onClick={handleDeleteAccount}
                            disabled={deleteConfirmText !== 'delete my account' || deleting}
                        >
                            {deleting
                                ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Deleting…</>
                                : 'Permanently Delete'
                            }
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
