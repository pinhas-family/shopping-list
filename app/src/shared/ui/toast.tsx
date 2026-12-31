export interface ToastState { msg: string; undo?: () => void }

export function Toast({ toast, onClose }: { toast: ToastState; onClose: () => void }) {
  return (
    <div className="toast" role="status" aria-live="polite">
      <span>{toast.msg}</span>
      {toast.undo && (
        <button type="button" className="toast-undo"
          onClick={() => { onClose(); toast.undo?.() }}>
          ביטול
        </button>
      )}
    </div>
  )
}
