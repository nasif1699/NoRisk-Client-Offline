import { type FormEvent, useCallback, useState } from "react";
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { Modal } from "../ui/Modal";
import { SearchStyleInput } from "../ui/Input";
import { Button } from "../ui/buttons/Button";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import { ABOVE_DROPDOWNS, useGlobalModal } from "../../hooks/useGlobalModal";

const OFFLINE_ACCOUNT_MODAL_ID = "offline-account";
const VALID_USERNAME = /^[a-zA-Z0-9_]{3,16}$/;

/**
 * Opens the username-only offline account flow, above the account dropdown
 * and any modal that asked for sign-in (mirrors how the username setup
 * modal is layered in App.tsx).
 */
export function useOfflineAccountModal() {
  const { showModal, hideModal } = useGlobalModal();
  return useCallback(() => {
    showModal(
      OFFLINE_ACCOUNT_MODAL_ID,
      <OfflineAccountModal onClose={() => hideModal(OFFLINE_ACCOUNT_MODAL_ID)} />,
      ABOVE_DROPDOWNS,
    );
  }, [showModal, hideModal]);
}

export function OfflineAccountModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const addOfflineAccount = useMinecraftAuthStore((s) => s.addOfflineAccount);
  const [username, setUsername] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const valid = VALID_USERNAME.test(username);
  const canSubmit = valid && !saving;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    setFailed(false);
    try {
      await addOfflineAccount(username);
      onClose();
    } catch (err) {
      console.error("Failed to add the offline account:", err);
      setFailed(true);
      setSaving(false);
    }
  };

  return (
    <Modal
      title={t("auth.offline.title")}
      titleIcon={<Icon icon="solar:user-id-bold" className="w-5 h-5" />}
      onClose={onClose}
      closeOnClickOutside={!saving}
      hideCloseButton={saving}
      width="sm"
    >
      <form onSubmit={submit} className="p-6 space-y-4">
        <p className="text-sm font-minecraft text-white/70 leading-relaxed">
          {t("auth.offline.description")}
        </p>
        <div className="space-y-2">
          <SearchStyleInput
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              setFailed(false);
            }}
            placeholder={t("auth.username.placeholder")}
            icon="solar:user-bold"
            maxLength={16}
            disabled={saving}
            autoCapitalize="off"
            autoCorrect="off"
            autoFocus
          />
          {failed ? (
            <p className="flex items-center gap-2 text-xs font-minecraft text-red-400">
              <Icon icon="solar:danger-triangle-bold" className="w-4 h-4 flex-shrink-0" />
              {t("auth.offline.failed")}
            </p>
          ) : valid ? (
            <p className="flex items-center gap-2 text-xs font-minecraft text-emerald-400">
              <Icon icon="solar:check-circle-bold" className="w-4 h-4 flex-shrink-0" />
              {t("auth.offline.ready")}
            </p>
          ) : (
            <p className="flex items-center gap-2 text-xs font-minecraft text-white/50">
              <Icon icon="solar:info-circle-bold" className="w-4 h-4 flex-shrink-0" />
              {t("auth.username.status.RULES")}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="ghost" size="md" onClick={onClose} disabled={saving}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" size="md" disabled={!canSubmit}>
            {t(saving ? "auth.processing" : "auth.offline.submit")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
