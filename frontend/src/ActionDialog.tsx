import { AnimatePresence, motion } from "framer-motion";
import { useModal } from "./useModal";
import { translate, type Language } from "./i18n";
import { Glass } from "glisse";
import { CircleAlert } from "lucide-react";
import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { glassFade, glassSlide } from "./glassMotion";
import { useMotionPreferences } from "./MotionPreferences";

type Request = {
  title: string;
  message?: string;
  initialValue?: string;
  confirmLabel: string;
  danger?: boolean;
};
const DialogContext = createContext<
  (request: Request) => Promise<string | null>
>(async () => null);
export const useActionDialog = () => useContext(DialogContext);

export function ActionDialogProvider({ children, language }: { children: ReactNode; language: Language }) {
  const { active } = useMotionPreferences();
  const [dialog, setDialog] = useState<
    (Request & { resolve: (value: string | null) => void }) | null
  >(null);
  const pendingDialog = useRef<typeof dialog>(null);
  const [input, setInput] = useState("");
  const close = (value: string | null) => {
    if (dialog !== pendingDialog.current) return;
    pendingDialog.current = null;
    dialog?.resolve(value);
    setDialog(null);
  };
  const modal = useModal<HTMLFormElement>(!!dialog, () => close(null));
  const shell = document.querySelector(".app-shell");
  return (
    <DialogContext.Provider
      value={(request) =>
        new Promise((resolve) => {
          pendingDialog.current?.resolve(null);
          const next = { ...request, resolve };
          pendingDialog.current = next;
          setInput(request.initialValue ?? "");
          setDialog(next);
        })
      }
    >
      {children}
      {shell &&
        createPortal(
          <AnimatePresence>
            {dialog && (
              <motion.div
                className="modal-scrim"
                {...(active.menus && glassFade)}
                onMouseDown={() => close(null)}
              >
                <motion.form
                  {...modal}
                  aria-label={dialog.title}
                  className="create-dialog action-dialog"
                  {...(active.menus && glassSlide(8))}
                  onMouseDown={(event) => event.stopPropagation()}
                  onSubmit={(event) => {
                    event.preventDefault();
                    close(input.trim());
                  }}
                >
                  <Glass className="optical-surface optical-overlay" aria-hidden="true" />
                  <h2 className={dialog.danger ? "danger-dialog-title" : ""}>
                    {dialog.danger && <CircleAlert size={19} />}
                    {dialog.title}
                  </h2>
                  {dialog.message && <p>{dialog.message}</p>}
                  {dialog.initialValue !== undefined && (
                    <input
                      aria-label={dialog.title}
                      value={input}
                      required
                      data-initial-focus
                      onFocus={(event) => event.currentTarget.select()}
                      onChange={(event) => setInput(event.target.value)}
                    />
                  )}
                  <div className="dialog-actions">
                    <button
                      data-initial-focus={dialog.initialValue === undefined || undefined}
                      className="secondary-button"
                      type="button"
                      onClick={() => close(null)}
                    >
                      {translate(language, "取消")}
                    </button>
                    <button
                      className={`primary-button ${dialog.danger ? "danger-button" : ""}`}
                      type="submit"
                      disabled={
                        dialog.initialValue !== undefined && !input.trim()
                      }
                    >
                      {dialog.confirmLabel}
                    </button>
                  </div>
                </motion.form>
              </motion.div>
            )}
          </AnimatePresence>,
          shell,
        )}
    </DialogContext.Provider>
  );
}
