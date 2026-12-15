import { useId, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { format, formatDistanceToNow } from "date-fns";
import { AlertCircle, AlertTriangle, Check, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { HoldToConfirm } from "@/components/ui/hold-to-confirm";
import { SelectionPill } from "@/components/ui/selection-pill";
import { useAuth } from "@/contexts/auth-context";
import { useApiKeys, useCreateApiKey, useRevokeApiKey, useScopeCatalog } from "@/hooks/use-api-keys";
import { useUsers } from "@/hooks/use-users";
import { copyText } from "@/lib/feed";
import { cn } from "@/lib/utils";
import {
    expiresAt,
    expiryLabels,
    keyState,
    scopeLabel,
    scopesFor,
    type Expiry,
    type LevelChoice,
} from "@/lib/api-keys";
import type { ApiKey, CreatedApiKey, ScopeCatalog } from "@/types/api";

const LEVELS: { value: LevelChoice; label: string }[] = [
    { value: "none", label: "None" },
    { value: "read", label: "Read" },
    { value: "write", label: "Write" },
    { value: "admin", label: "Admin" },
];

// Segmented is a radio group of options with the app's gliding highlight.
function Segmented<T extends string>({
    label,
    value,
    options,
    onChange,
    disabled,
}: {
    label: string;
    value: T;
    options: { value: T; label: string }[];
    onChange: (v: T) => void;
    disabled?: boolean;
}) {
    const group = useId();
    return (
        <div
            role="radiogroup"
            aria-label={label}
            aria-disabled={disabled}
            className={cn("flex rounded-full border border-border bg-popover p-[3px]", disabled && "opacity-40")}
        >
            {options.map((o) => (
                <button
                    key={o.value}
                    type="button"
                    role="radio"
                    aria-checked={value === o.value}
                    disabled={disabled}
                    onClick={() => onChange(o.value)}
                    className={cn(
                        "relative isolate min-h-8 flex-1 whitespace-nowrap rounded-full px-3 text-[13px] transition-colors",
                        value === o.value ? "font-semibold text-background" : "font-medium text-foreground/80",
                    )}
                >
                    {value === o.value && <SelectionPill group={group} className="rounded-full bg-foreground" />}
                    {o.label}
                </button>
            ))}
        </div>
    );
}

function ScopeChips({ scopes, catalog }: { scopes: string[]; catalog?: ScopeCatalog }) {
    if (scopes.length === 0) {
        return <span className="text-xs text-muted-foreground">No scopes</span>;
    }
    return (
        <div className="flex flex-wrap gap-1.5">
            {scopes.map((s) => (
                <span
                    key={s}
                    title={s}
                    className={cn(
                        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs",
                        s === "admin" ? "border-destructive/40 text-destructive" : "border-border text-foreground/80",
                    )}
                >
                    {scopeLabel(catalog, s)}
                </span>
            ))}
        </div>
    );
}

function CreateKeyDialog({
    open,
    onOpenChange,
    catalog,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    catalog?: ScopeCatalog;
}) {
    const createKey = useCreateApiKey();
    const [label, setLabel] = useState("");
    const [levels, setLevels] = useState<Record<string, LevelChoice>>({});
    const [fullAdmin, setFullAdmin] = useState(false);
    const [expiry, setExpiry] = useState<Expiry>("never");
    const [created, setCreated] = useState<CreatedApiKey | null>(null);
    const [copied, setCopied] = useState(false);

    const scopes = catalog ? scopesFor(catalog, levels, fullAdmin) : [];
    const canCreate = !!catalog && label.trim() !== "" && scopes.length > 0 && !createKey.isPending;

    const close = (next: boolean) => {
        if (next) return onOpenChange(true);
        onOpenChange(false);
        // Clear once it has closed, so the key never shows again.
        setTimeout(() => {
            setLabel("");
            setLevels({});
            setFullAdmin(false);
            setExpiry("never");
            setCreated(null);
            setCopied(false);
            createKey.reset();
        }, 200);
    };

    const submit = () => {
        if (!canCreate) return;
        createKey.mutate(
            { label: label.trim(), scopes, expires_at: expiresAt(expiry, new Date()) },
            { onSuccess: (key) => setCreated(key) },
        );
    };

    const copy = async () => {
        if (!created) return;
        await copyText(created.key);
        setCopied(true);
    };

    return (
        <Dialog open={open} onOpenChange={close}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto">
                {created ? (
                    <>
                        <DialogHeader>
                            <DialogTitle>Copy your key</DialogTitle>
                            <DialogDescription>
                                This is the only time the key is shown. The gateway keeps just its hash.
                            </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-3">
                            <div className="flex items-stretch gap-2">
                                <code className="min-w-0 flex-1 select-all break-all rounded-lg border border-border bg-muted/40 px-3 py-2 font-mono text-xs">
                                    {created.key}
                                </code>
                                <Button variant="outline" onClick={copy} aria-label="Copy key" className="h-auto">
                                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                                    {copied ? "Copied" : "Copy"}
                                </Button>
                            </div>
                            <div className="text-sm">
                                <span className="text-muted-foreground">{created.label}</span>
                                <div className="mt-1.5">
                                    <ScopeChips scopes={created.scopes} catalog={catalog} />
                                </div>
                            </div>
                        </div>
                        <DialogFooter>
                            <Button onClick={() => close(false)}>Done</Button>
                        </DialogFooter>
                    </>
                ) : (
                    <>
                        <DialogHeader>
                            <DialogTitle>New API key</DialogTitle>
                            <DialogDescription>
                                The key belongs to you and can reach only what you can, within these scopes.
                            </DialogDescription>
                        </DialogHeader>
                        {createKey.error && (
                            <Alert variant="destructive">
                                <AlertCircle className="h-4 w-4" />
                                <AlertDescription>{createKey.error.message}</AlertDescription>
                            </Alert>
                        )}
                        <form
                            className="space-y-5"
                            onSubmit={(e) => {
                                e.preventDefault();
                                submit();
                            }}
                        >
                            <div className="space-y-2">
                                <Label htmlFor="key-label">Label</Label>
                                <Input
                                    id="key-label"
                                    value={label}
                                    onChange={(e) => setLabel(e.target.value)}
                                    placeholder="e.g. claude-connector"
                                    autoComplete="off"
                                />
                            </div>

                            <fieldset className="space-y-3">
                                <legend className="mb-1 text-sm font-medium">Access</legend>
                                {catalog ? (
                                    catalog.services.map((svc) => (
                                        <div key={svc.name} className="space-y-1.5">
                                            <div className="flex items-baseline justify-between gap-2">
                                                <span className="text-sm">{svc.label}</span>
                                                <span className="font-mono text-[11px] text-muted-foreground">{svc.name}</span>
                                            </div>
                                            <Segmented
                                                label={`${svc.label} access`}
                                                value={fullAdmin ? "admin" : levels[svc.name] ?? "none"}
                                                options={LEVELS}
                                                disabled={fullAdmin}
                                                onChange={(v) => setLevels((l) => ({ ...l, [svc.name]: v }))}
                                            />
                                        </div>
                                    ))
                                ) : (
                                    <div className="h-24 animate-pulse rounded-lg bg-muted/40" />
                                )}
                                <p className="text-xs text-muted-foreground">
                                    Write includes read. Admin covers the service's read and write and its admin routes.
                                </p>
                                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3">
                                    <input
                                        type="checkbox"
                                        checked={fullAdmin}
                                        onChange={(e) => setFullAdmin(e.target.checked)}
                                        className="mt-0.5 h-4 w-4 accent-[var(--destructive)]"
                                    />
                                    <span className="text-sm">
                                        <span className="font-medium">Full admin</span>
                                        <span className="block text-xs text-muted-foreground">
                                            Every service, plus managing users, keys, services and backups.
                                        </span>
                                    </span>
                                </label>
                                {fullAdmin && (
                                    <p className="flex items-start gap-2 text-xs text-destructive">
                                        <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
                                        Anyone holding this key can do anything you can. Give it an expiry if you can.
                                    </p>
                                )}
                            </fieldset>

                            <div className="space-y-2">
                                <span className="text-sm font-medium">
                                    Expires
                                </span>
                                <Segmented
                                    label="Expires"
                                    value={expiry}
                                    options={(Object.keys(expiryLabels) as Expiry[]).map((e) => ({
                                        value: e,
                                        label: expiryLabels[e],
                                    }))}
                                    onChange={setExpiry}
                                />
                            </div>

                            <div className="rounded-lg border border-dashed border-border p-3">
                                <div className="mb-1.5 text-xs text-muted-foreground">The key will carry</div>
                                {scopes.length > 0 ? (
                                    <code className="font-mono text-xs break-words">{scopes.join(" ")}</code>
                                ) : (
                                    <span className="text-xs text-muted-foreground">Pick at least one service.</span>
                                )}
                            </div>

                            <DialogFooter>
                                <Button type="button" variant="outline" onClick={() => close(false)}>
                                    Cancel
                                </Button>
                                <Button type="submit" disabled={!canCreate}>
                                    {createKey.isPending ? "Creating…" : "Create key"}
                                </Button>
                            </DialogFooter>
                        </form>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

function KeyRow({
    apiKey,
    owner,
    catalog,
    onRevoke,
}: {
    apiKey: ApiKey;
    owner: string;
    catalog?: ScopeCatalog;
    onRevoke: (key: ApiKey) => void;
}) {
    const state = keyState(apiKey, new Date());
    return (
        <li className={cn("flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center", state !== "active" && "opacity-60")}>
            <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{apiKey.label}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">{apiKey.key_prefix}…</span>
                    {state !== "active" && (
                        <span className="rounded-full border border-border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                            {state}
                        </span>
                    )}
                </div>
                <ScopeChips scopes={apiKey.scopes} catalog={catalog} />
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    <span>{owner}</span>
                    <span>Created {format(new Date(apiKey.created_at), "MMM d, yyyy")}</span>
                    <span>
                        {apiKey.last_used_at
                            ? `Used ${formatDistanceToNow(new Date(apiKey.last_used_at), { addSuffix: true })}`
                            : "Never used"}
                    </span>
                    {state === "revoked" && apiKey.revoked_at ? (
                        <span>Revoked {format(new Date(apiKey.revoked_at), "MMM d, yyyy")}</span>
                    ) : (
                        <span>
                            {apiKey.expires_at
                                ? `${state === "expired" ? "Expired" : "Expires"} ${format(new Date(apiKey.expires_at), "MMM d, yyyy")}`
                                : "Never expires"}
                        </span>
                    )}
                </div>
            </div>
            {state !== "revoked" && (
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onRevoke(apiKey)}
                    className="self-start text-muted-foreground hover:text-destructive sm:self-center"
                >
                    <Trash2 className="h-4 w-4" />
                    Revoke
                </Button>
            )}
        </li>
    );
}

export default function ApiKeysPage() {
    const navigate = useNavigate();
    const { user, isAdmin, isLoading: authLoading } = useAuth();
    const keys = useApiKeys();
    const catalog = useScopeCatalog();
    const users = useUsers();
    const revokeKey = useRevokeApiKey();

    const [createOpen, setCreateOpen] = useState(false);
    const [revoking, setRevoking] = useState<ApiKey | null>(null);
    const [showInactive, setShowInactive] = useState(false);

    if (!authLoading && !isAdmin) {
        navigate("/dashboard", { replace: true });
        return null;
    }

    // DESIGN.md: skeletal blocks, not spinners.
    if (keys.isLoading || authLoading) {
        return (
            <div className="px-4 md:px-6 py-6 space-y-6" aria-busy="true" aria-label="Loading API keys">
                <div className="h-14 w-64 rounded-md bg-muted/40 animate-pulse" />
                <div className="h-9 w-32 rounded-md bg-muted/40 animate-pulse" />
                <div className="h-40 rounded-lg border border-border bg-muted/20 animate-pulse" />
            </div>
        );
    }

    const ownerName = (id?: string) => {
        if (!id) return "Unknown owner";
        if (id === user?.id) return "You";
        return users.data?.find((u) => u.id === id)?.email ?? "Deleted user";
    };

    const now = new Date();
    const all = keys.data ?? [];
    const inactive = all.filter((k) => keyState(k, now) !== "active").length;
    const shown = showInactive ? all : all.filter((k) => keyState(k, now) === "active");

    return (
        <div className="px-4 md:px-6 py-6">
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mb-8">
                <div className="flex items-center gap-3 mb-2">
                    <KeyRound className="w-6 h-6 text-destructive" />
                    <h1 className="text-2xl text-primary">API keys</h1>
                </div>
                <p className="text-muted-foreground">
                    Keys for scripts and integrations, sent as <code className="font-mono text-sm">Authorization: Bearer</code>
                </p>
            </motion.div>

            {(keys.error || catalog.error) && (
                <Alert variant="destructive" className="mb-6">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>{(keys.error ?? catalog.error)?.message}</AlertDescription>
                </Alert>
            )}

            <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
                className="flex flex-wrap items-center gap-4 mb-6"
            >
                <Button onClick={() => setCreateOpen(true)} className="bg-primary text-primary-foreground hover:bg-primary/90">
                    <Plus className="w-4 h-4" />
                    New key
                </Button>
                {inactive > 0 && (
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                        <input
                            type="checkbox"
                            checked={showInactive}
                            onChange={(e) => setShowInactive(e.target.checked)}
                            className="h-4 w-4"
                        />
                        Show revoked and expired ({inactive})
                    </label>
                )}
            </motion.div>

            <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                className="rounded-lg border border-border bg-card/50"
            >
                {shown.length === 0 ? (
                    <div className="py-10 text-center text-muted-foreground">
                        <KeyRound className="w-8 h-8 mx-auto mb-2 opacity-50" />
                        <p>No active keys.</p>
                        <Button variant="link" onClick={() => setCreateOpen(true)}>
                            Create one
                        </Button>
                    </div>
                ) : (
                    <ul className="divide-y divide-border">
                        {shown.map((k) => (
                            <KeyRow
                                key={k.id}
                                apiKey={k}
                                owner={ownerName(k.owner_user_id)}
                                catalog={catalog.data}
                                onRevoke={setRevoking}
                            />
                        ))}
                    </ul>
                )}
            </motion.div>

            <CreateKeyDialog open={createOpen} onOpenChange={setCreateOpen} catalog={catalog.data} />

            <Dialog
                open={!!revoking}
                onOpenChange={(open) => {
                    if (!open) {
                        setRevoking(null);
                        revokeKey.reset();
                    }
                }}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Revoke key</DialogTitle>
                        <DialogDescription>
                            <span className="font-medium text-foreground">{revoking?.label}</span> stops working right
                            away, for every script and connector that uses it. This can't be undone.
                        </DialogDescription>
                    </DialogHeader>
                    {revokeKey.error && (
                        <Alert variant="destructive">
                            <AlertCircle className="h-4 w-4" />
                            <AlertDescription>{revokeKey.error.message}</AlertDescription>
                        </Alert>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setRevoking(null)}>
                            Cancel
                        </Button>
                        <HoldToConfirm
                            pending={revokeKey.isPending}
                            onConfirm={() =>
                                revoking &&
                                revokeKey.mutate(revoking.id, {
                                    onSuccess: () => setRevoking(null),
                                })
                            }
                        >
                            Hold to revoke
                        </HoldToConfirm>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
