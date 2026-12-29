#import <AppKit/AppKit.h>
#import <objc/runtime.h>

// These logical sizes match window-chrome.css and never follow CSS font scaling.
static const CGFloat ChromeHeight = 44;
static const CGFloat ControlsWidth = 56;
static const CGFloat ButtonGap = 3;
static char ChromeAssociation;
typedef void (*FullscreenChanged)(void *, bool);
typedef void (*ReleaseContext)(void *);

@class MftpChromeLayoutView;

@interface MftpWindowChrome : NSObject
@property(nonatomic, weak) NSWindow *window;
@property(nonatomic, strong) NSMutableArray *observers;
@property(nonatomic) BOOL transitioning;
@property(nonatomic) BOOL exitingFullscreen;
@property(nonatomic) BOOL layingOut;
@property(nonatomic, strong) MftpChromeLayoutView *layoutView;
@property(nonatomic) void *context;
@property(nonatomic) FullscreenChanged changed;
@property(nonatomic) ReleaseContext releaseContext;
- (void)layout;
- (void)invalidate;
- (void)attachLayoutView;
@end

// Only subclass our own transparent view. AppKit and KVO both manage system
// view classes; replacing their isa breaks full-screen appearance and teardown.
@interface MftpChromeLayoutView : NSView
@property(nonatomic, weak) MftpWindowChrome *chrome;
@end
@implementation MftpChromeLayoutView
- (NSView *)hitTest:(NSPoint)point { return nil; }
- (BOOL)isAccessibilityElement { return NO; }
- (void)viewWillDraw {
  [super viewWillDraw];
  [self.chrome layout];
}
- (void)drawRect:(NSRect)dirtyRect {}
@end

@implementation MftpWindowChrome
- (void)attachLayoutView {
  NSView *content = self.window.contentView;
  if (!content || self.layoutView.superview == content) return;
  [self.layoutView removeFromSuperview];
  MftpChromeLayoutView *view = [[MftpChromeLayoutView alloc] initWithFrame:
      NSMakeRect(0, content.isFlipped ? 0 : NSHeight(content.bounds) - ChromeHeight,
                 ControlsWidth, ChromeHeight)];
  view.chrome = self;
  view.autoresizingMask = content.isFlipped ? NSViewMaxYMargin : NSViewMinYMargin;
  self.layoutView = view;
  [content addSubview:view];
}

- (void)layout {
  NSWindow *window = self.window;
  if (!window || self.layingOut || (!self.exitingFullscreen && (self.transitioning ||
      (window.styleMask & NSWindowStyleMaskFullScreen)))) return;
  self.layingOut = YES;
  [self attachLayoutView];

  NSButton *close = [window standardWindowButton:NSWindowCloseButton];
  NSButton *minimize = [window standardWindowButton:NSWindowMiniaturizeButton];
  NSButton *zoom = [window standardWindowButton:NSWindowZoomButton];
  NSView *content = window.contentView;
  NSView *titlebar = close.superview.superview;
  if (!close || !minimize || !zoom || !content || !titlebar.superview) {
    self.layingOut = NO;
    return;
  }

  // Restore the entire windowed geometry from will-exit onward. Deferring its
  // height or button Y until did-exit exposes the native position for a frame
  // before snapping to our 44-point header. AppKit still owns window animation.
  NSRect barFrame = titlebar.frame;
  barFrame.size.height = ChromeHeight;
  barFrame.origin.y = titlebar.superview.isFlipped
      ? 0 : NSHeight(titlebar.superview.bounds) - ChromeHeight;
  if (!NSEqualRects(titlebar.frame, barFrame)) titlebar.frame = barFrame;
  [titlebar layoutSubtreeIfNeeded];

  NSArray<NSButton *> *buttons = @[close, minimize, zoom];
  CGFloat total = NSWidth(close.frame) + NSWidth(minimize.frame) +
      NSWidth(zoom.frame) + ButtonGap * 2;
  CGFloat x = MAX(2, (ControlsWidth - total) / 2);
  CGFloat y = content.isFlipped ? ChromeHeight / 2
      : NSHeight(content.bounds) - ChromeHeight / 2;
  for (NSButton *button in buttons) {
    NSRect frame = button.frame;
    NSPoint center = [button.superview
        convertPoint:NSMakePoint(x + NSWidth(frame) / 2, y) fromView:content];
    frame.origin.x = center.x - NSWidth(frame) / 2;
    frame.origin.y = center.y - NSHeight(frame) / 2;
    if (!NSEqualRects(button.frame, frame)) button.frame = frame;
    x += NSWidth(frame) + ButtonGap;
  }
  self.layingOut = NO;
}

- (void)invalidate {
  self.layoutView.chrome = nil;
  [self.layoutView removeFromSuperview];
  self.layoutView = nil;
  for (id observer in self.observers) {
    [NSNotificationCenter.defaultCenter removeObserver:observer];
  }
  [self.observers removeAllObjects];
  self.window = nil;
  if (self.context) {
    self.releaseContext(self.context);
    self.context = NULL;
  }
}

- (void)dealloc {
  _layoutView.chrome = nil;
  [_layoutView removeFromSuperview];
  for (id observer in _observers) {
    [NSNotificationCenter.defaultCenter removeObserver:observer];
  }
  if (_context) _releaseContext(_context);
}
@end

void mftp_window_chrome_install(void *rawWindow, void *context,
    FullscreenChanged changed, ReleaseContext releaseContext) {
  NSWindow *window = (__bridge NSWindow *)rawWindow;
  if (!window) { releaseContext(context); return; }
  if (!NSThread.isMainThread) {
    dispatch_async(dispatch_get_main_queue(), ^{
      mftp_window_chrome_install((__bridge void *)window, context, changed, releaseContext);
    });
    return;
  }
  if (objc_getAssociatedObject(window, &ChromeAssociation)) {
    releaseContext(context);
    return;
  }
  MftpWindowChrome *chrome = [MftpWindowChrome new];
  chrome.window = window;
  chrome.observers = [NSMutableArray new];
  chrome.context = context;
  chrome.changed = changed;
  chrome.releaseContext = releaseContext;
  objc_setAssociatedObject(window, &ChromeAssociation, chrome,
                           OBJC_ASSOCIATION_RETAIN_NONATOMIC);
  __weak MftpWindowChrome *weakChrome = chrome;
  NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
  NSArray *events = @[NSWindowDidUpdateNotification, NSWindowDidChangeOcclusionStateNotification,
      NSWindowDidResizeNotification, NSWindowDidEndLiveResizeNotification, NSWindowDidBecomeKeyNotification,
      NSWindowDidResignKeyNotification, NSWindowDidChangeBackingPropertiesNotification,
      NSWindowDidDeminiaturizeNotification, NSWindowWillEnterFullScreenNotification,
      NSWindowDidEnterFullScreenNotification, NSWindowWillExitFullScreenNotification,
      NSWindowDidExitFullScreenNotification, NSWindowWillCloseNotification];
  for (NSNotificationName name in events) {
    id observer = [center addObserverForName:name object:window
        queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
      MftpWindowChrome *owner = weakChrome;
      if (!owner || !owner.context) return;
      if ([note.name isEqualToString:NSWindowWillCloseNotification]) {
        [owner invalidate];
        objc_setAssociatedObject(note.object, &ChromeAssociation, nil,
                                 OBJC_ASSOCIATION_RETAIN_NONATOMIC);
        return;
      }
      if ([note.name isEqualToString:NSWindowWillEnterFullScreenNotification]) {
        owner.transitioning = YES;
        owner.exitingFullscreen = NO;
        owner.changed(owner.context, true);
      } else if ([note.name isEqualToString:NSWindowWillExitFullScreenNotification]) {
        owner.transitioning = YES;
        owner.exitingFullscreen = YES;
        // Reserve the traffic-light strip before AppKit brings the buttons back.
        owner.changed(owner.context, false);
      } else if ([note.name isEqualToString:NSWindowDidEnterFullScreenNotification] ||
                 [note.name isEqualToString:NSWindowDidExitFullScreenNotification]) {
        owner.transitioning = NO;
        owner.exitingFullscreen = NO;
        owner.changed(owner.context,
            [note.name isEqualToString:NSWindowDidEnterFullScreenNotification]);
      }
      // Apply synchronously, then correct any later native layout in our own
      // view's pre-display pass. Window updates also cover the initial show,
      // which can reset button spacing after Tauri setup has returned.
      [owner layout];
      if (![note.name isEqualToString:NSWindowDidUpdateNotification]) {
        owner.layoutView.needsDisplay = YES;
      }
    }];
    [chrome.observers addObject:observer];
  }
  // Do not observe standard button frames: AppKit updates them during window
  // layout. Writing those frames from their own notification creates a
  // feedback loop and makes the traffic lights visibly fight the native layout.
  // Reapply after native layout/lifecycle changes, never from button frames.
  [chrome layout];
}
