#import <AppKit/AppKit.h>
#include <assert.h>
#import <objc/runtime.h>

#import "../../../src-tauri/src/adapters/window_chrome/WindowChrome.m"

// No NSApplication, NSWindow, WebView, app data or credentials are created.
// Plain NSViews model the native button geometry; notifications drive the
// production adapter without launching or operating a desktop application.
@interface FixtureChromeWindow : NSObject
@property(nonatomic, strong) NSView *contentView;
@property(nonatomic, strong) NSView *root;
@property(nonatomic, strong) NSArray<NSView *> *buttons;
@property(nonatomic) NSWindowStyleMask styleMask;
- (NSButton *)standardWindowButton:(NSWindowButton)button;
@end
@implementation FixtureChromeWindow
- (NSButton *)standardWindowButton:(NSWindowButton)button {
  return (NSButton *)self.buttons[button];
}
@end

@interface FixtureFrameObserver : NSObject
@property(nonatomic) NSUInteger changes;
@end
@implementation FixtureFrameObserver
- (void)observeValueForKeyPath:(NSString *)keyPath ofObject:(id)object
                       change:(NSDictionary *)change context:(void *)context {
  self.changes++;
}
@end

static NSUInteger releases;
static NSMutableArray<NSNumber *> *fullscreenChanges;
static void releaseFixture(void *context) {
  assert(context == &releases);
  releases++;
}
static void changedFixture(void *context, bool fullscreen) {
  assert(context == &releases);
  [fullscreenChanges addObject:@(fullscreen)];
}

static void notify(FixtureChromeWindow *window, NSNotificationName name) {
  [NSNotificationCenter.defaultCenter postNotificationName:name object:window];
}

static void resetNativeButtons(FixtureChromeWindow *window, CGFloat y) {
  for (NSUInteger index = 0; index < window.buttons.count; index++) {
    window.buttons[index].frame = NSMakeRect(12 + index * 20, y, 14, 14);
  }
}

static void resetNativeTitlebar(FixtureChromeWindow *window) {
  NSView *titlebar = window.buttons[0].superview.superview;
  titlebar.frame = NSMakeRect(0, NSHeight(window.root.bounds) - 28,
                             NSWidth(window.root.bounds), 28);
}

static void assertCompact(FixtureChromeWindow *window) {
  NSView *titlebar = window.buttons[0].superview.superview;
  assert(NSHeight(titlebar.frame) == 44);
  assert(NSMaxY(titlebar.frame) == NSHeight(window.root.bounds));
  for (NSUInteger index = 0; index < window.buttons.count; index++) {
    NSView *button = window.buttons[index];
    NSRect frame = button.frame;
    assert(NSMinX(frame) == 4 + index * 17);
    assert(NSMaxX(frame) <= 56);
    NSPoint center = [button.superview
        convertPoint:NSMakePoint(NSMidX(frame), NSMidY(frame))
        toView:window.contentView];
    assert(center.y == NSHeight(window.contentView.bounds) - 22);
  }
}

static FixtureChromeWindow *makeWindow(void) {
  FixtureChromeWindow *window = [FixtureChromeWindow new];
  window.root = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 1120, 760)];
  window.contentView = [[NSView alloc] initWithFrame:window.root.bounds];
  [window.root addSubview:window.contentView];
  NSView *titlebar = [[NSView alloc] initWithFrame:NSMakeRect(0, 732, 1120, 28)];
  NSView *group = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 1120, 44)];
  [window.root addSubview:titlebar];
  [titlebar addSubview:group];
  NSMutableArray *buttons = [NSMutableArray new];
  for (NSUInteger index = 0; index < 3; index++) {
    NSView *button = [[NSView alloc] initWithFrame:NSZeroRect];
    [group addSubview:button];
    [buttons addObject:button];
  }
  window.buttons = buttons;
  resetNativeButtons(window, 7);
  return window;
}

int main(void) {
  @autoreleasepool {
    assert(NSApp == nil);
    fullscreenChanges = [NSMutableArray new];
    FixtureChromeWindow *window = makeWindow();
    FixtureFrameObserver *observer = [FixtureFrameObserver new];
    [window.root addObserver:observer forKeyPath:@"frame" options:0 context:NULL];
    Class observedClass = object_getClass(window.root);
    mftp_window_chrome_install((__bridge void *)window, &releases,
                              changedFixture, releaseFixture);
    // Keep KVO's runtime class intact throughout installation and full screen.
    assert(object_getClass(window.root) == observedClass);
    assertCompact(window);
    MftpWindowChrome *chrome = objc_getAssociatedObject(window, &ChromeAssociation);
    assert(chrome.layoutView.superview == window.contentView);
    assert([chrome.layoutView hitTest:NSMakePoint(10, 10)] == nil);
    assert(!chrome.layoutView.isAccessibilityElement);

    // AppKit may replace initial geometry after setup, including before display.
    resetNativeButtons(window, 7);
    notify(window, NSWindowDidUpdateNotification);
    assertCompact(window);
    resetNativeButtons(window, 7);
    [chrome.layoutView viewWillDraw];
    assertCompact(window);
    resetNativeButtons(window, 7);
    notify(window, NSWindowDidChangeOcclusionStateNotification);
    assertCompact(window);

    for (NSUInteger cycle = 0; cycle < 30; cycle++) {
      window.root.frame = NSMakeRect(0, 0, 900 + cycle, 700 + cycle);
      window.contentView.frame = window.root.bounds;
      resetNativeButtons(window, 7);
      notify(window, NSWindowDidResizeNotification);
      assertCompact(window);
      notify(window, NSWindowWillEnterFullScreenNotification);
      assert(fullscreenChanges.lastObject.boolValue);
      resetNativeButtons(window, 9);
      resetNativeTitlebar(window);
      notify(window, NSWindowDidUpdateNotification);
      [chrome.layoutView viewWillDraw];
      assert(NSMinX(window.buttons[0].frame) == 12);
      window.styleMask = NSWindowStyleMaskFullScreen;
      notify(window, NSWindowDidEnterFullScreenNotification);
      assert(fullscreenChanges.lastObject.boolValue);
      notify(window, NSWindowWillExitFullScreenNotification);
      assert(!fullscreenChanges.lastObject.boolValue);
      // Restore both axes and titlebar height before exit has completed.
      assertCompact(window);
      resetNativeButtons(window, 11);
      resetNativeTitlebar(window);
      [chrome.layoutView viewWillDraw];
      assertCompact(window);
      NSArray<NSValue *> *exitFrames = @[
          [NSValue valueWithRect:window.buttons[0].frame],
          [NSValue valueWithRect:window.buttons[1].frame],
          [NSValue valueWithRect:window.buttons[2].frame]];
      window.styleMask = 0;
      notify(window, NSWindowDidExitFullScreenNotification);
      assert(!fullscreenChanges.lastObject.boolValue);
      assertCompact(window);
      for (NSUInteger index = 0; index < window.buttons.count; index++) {
        assert(NSEqualRects(window.buttons[index].frame, exitFrames[index].rectValue));
      }
      assert(object_getClass(window.root) == observedClass);
    }
    assert(observer.changes > 0);
    [window.root removeObserver:observer forKeyPath:@"frame"];
    assert(fullscreenChanges.count == 120);

    // Duplicate install and close each release their own bridge context once.
    mftp_window_chrome_install((__bridge void *)window, &releases,
                              changedFixture, releaseFixture);
    assert(releases == 1);
    __weak NSView *layoutView = chrome.layoutView;
    notify(window, NSWindowWillCloseNotification);
    assert(releases == 2);
    assert(layoutView.superview == nil);
    assert(chrome.window == nil);
    assert(chrome.observers.count == 0);
    NSUInteger changes = fullscreenChanges.count;
    notify(window, NSWindowWillEnterFullScreenNotification);
    assert(fullscreenChanges.count == changes);
    chrome = nil;
    assert(NSApp == nil);
  }
  assert(releases == 2);
  puts("window chrome: in-memory lifecycle checks passed (no native window launched)");
  return 0;
}
