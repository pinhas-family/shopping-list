import { PopupHead } from '../../shared/ui/dialog'

const APP_ADDRESS = 'pinhas-shopping.pages.dev'

export function InstallDialog({ isIOS, canInstall, onClose, onInstall }: {
  isIOS: boolean
  canInstall: boolean
  onClose: () => void
  onInstall: () => void
}) {
  const videoSrc = isIOS ? '/install-iphone-guide.mp4' : '/install-android-guide.mp4'
  const posterSrc = isIOS ? '/install-iphone-guide.png' : '/install-android-guide.png'
  return (
    <div className="overlay" onClick={onClose}>
      <div className="verify card" role="dialog" aria-modal="true"
        aria-labelledby="installTitle" onClick={(e) => e.stopPropagation()}>
        <PopupHead id="installTitle" title="התקנת האפליקציה בטלפון" onClose={onClose} />
        <video key={videoSrc} className="install-video" controls playsInline preload="metadata"
          aria-label={isIOS ? 'סרטון התקנה באייפון' : 'סרטון התקנה באנדרואיד'}
          poster={posterSrc} src={videoSrc} />
        {isIOS ? (
          <div className="steps">
            <div>באייפון:</div>
            <div>1. פתחו את <span dir="ltr">{APP_ADDRESS}</span> ב־Safari.</div>
            <div>2. לחצו על כפתור השיתוף (ריבוע עם חץ למעלה).</div>
            <div>3. בחרו ״הוסף למסך הבית״ ואז ״הוסף״.</div>
            <div>האייקון הכחול יופיע במסך הבית כמו אפליקציה רגילה.</div>
          </div>
        ) : (
          <div className="steps">
            <div>באנדרואיד:</div>
            <div>1. פתחו את <span dir="ltr">{APP_ADDRESS}</span> ב־Chrome.</div>
            <div>2. לחצו על שלוש הנקודות למעלה.</div>
            <div>3. בחרו ״התקנת האפליקציה״ או ״הוספה למסך הבית״.</div>
            <div>האייקון הכחול יופיע במסך הבית כמו אפליקציה רגילה.</div>
          </div>
        )}
        <div className="verify-actions">
          <button type="button" className="ghost-btn" onClick={onClose}>סגירה</button>
          {canInstall && (
            <button type="button" className="primary" onClick={onInstall}>התקנה עכשיו</button>
          )}
        </div>
      </div>
    </div>
  )
}
