#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#include <assert.h>
#include <float.h>
#include <string.h>
#import <objc/runtime.h>

// Exercise the native reader with in-memory AX responses. No source app,
// accessibility permission or system preferences are needed.
static NSDictionary *attributes;
static NSMutableArray<NSString *> *modeRequests;
static NSDictionary *nodeAttributes;
static id hitNode;
static id fixtureAlternateNode;
static CGPoint fixtureAlternatePoint;
static BOOL fixtureRangesBusy;
static BOOL forbidSelectedText;
static AXError (*fixtureParameterized)(AXUIElementRef, CFStringRef, CFTypeRef, CFTypeRef *);
static AXError copyAttribute(AXUIElementRef element, CFStringRef key,
                             CFTypeRef *value) {
  assert(!forbidSelectedText || !CFEqual(key, kAXSelectedTextAttribute));
  if (fixtureRangesBusy && (CFEqual(key, kAXSelectedTextRangeAttribute) ||
                            CFEqual(key, CFSTR("AXSelectedTextMarkerRange"))))
    return kAXErrorCannotComplete;
  NSDictionary *values = nodeAttributes ? nodeAttributes[(__bridge id)element] : attributes;
  id result = values[(__bridge NSString *)key];
  if (!result)
    return kAXErrorNoValue;
  *value = CFBridgingRetain(result);
  return kAXErrorSuccess;
}

static AXError copyParameterized(AXUIElementRef element, CFStringRef key,
                                 CFTypeRef range, CFTypeRef *value) {
  if (fixtureParameterized)
    return fixtureParameterized(element, key, range, value);
  if (CFEqual(key, CFSTR("AXStringForTextMarkerRange")) ||
      CFEqual(key, CFSTR("AXBoundsForTextMarkerRange")))
    assert(CFEqual(range, CFSTR("document marker")));
  else
    assert((CFEqual(key, kAXStringForRangeParameterizedAttribute) ||
            CFEqual(key, kAXBoundsForRangeParameterizedAttribute)) &&
           CFGetTypeID(range) == AXValueGetTypeID());
  return copyAttribute(element, key, value);
}

static AXUIElementRef fakeApp(pid_t pid) {
  assert(pid == 42);
  return (AXUIElementRef)CFBridgingRetain(@(pid));
}

static AXError setAttribute(AXUIElementRef element, CFStringRef key,
                            CFTypeRef value) {
  assert(CFEqual(key, CFSTR("AXEnhancedUserInterface")) ||
         CFEqual(key, CFSTR("AXManualAccessibility")));
  [modeRequests addObject:[NSString stringWithFormat:@"%@=%@",
                                                     (__bridge NSString *)key,
                                                     [(__bridge id)value boolValue] ? @"1" : @"0"]];
  return kAXErrorSuccess;
}

static AXError hitAtPosition(AXUIElementRef element, float x, float y, AXUIElementRef *value) {
  id hit = fixtureAlternateNode && CGPointEqualToPoint(CGPointMake(x, y), fixtureAlternatePoint)
      ? fixtureAlternateNode : hitNode;
  *value = hit ? (AXUIElementRef)CFBridgingRetain(hit) : NULL;
  return hit ? kAXErrorSuccess : kAXErrorNoValue;
}

#define AXUIElementCopyElementAtPosition hitAtPosition
#define AXUIElementCopyAttributeValue copyAttribute
#define AXUIElementCopyParameterizedAttributeValue copyParameterized
#define AXUIElementSetAttributeValue setAttribute
#define AXUIElementCreateApplication fakeApp
#define AXUIElementSetMessagingTimeout(element, timeout) ((void)0)
#define AXIsProcessTrusted() ((Boolean)true)
#import "../../../src-tauri/src/modules/translation/selection/Selection.m"

static id axRange(CFIndex length) {
  CFRange range = CFRangeMake(0, length);
  return CFBridgingRelease(AXValueCreate(kAXValueCFRangeType, &range));
}

static id axBounds(CGRect bounds) {
  return CFBridgingRelease(AXValueCreate(kAXValueCGRectType, &bounds));
}

static unsigned starts, stops, keyboardStarts, keyboardStops;
static BOOL failMonitor;

static id addMonitor(id self, SEL cmd, NSEventMask mask,
                     void (^handler)(NSEvent *)) {
  if (mask == (NSEventMaskKeyDown | NSEventMaskKeyUp | NSEventMaskFlagsChanged)) {
    keyboardStarts++;
    return @"fixture-key-monitor";
  }
  assert(mask == (NSEventMaskLeftMouseDown | NSEventMaskLeftMouseUp));
  starts++;
  return failMonitor ? nil : @"fixture-monitor";
}

static void removeMonitor(id self, SEL cmd, id token) {
  if ([token isEqual:@"fixture-monitor"])
    stops++;
  else {
    assert([token isEqual:@"fixture-key-monitor"]);
    keyboardStops++;
  }
}

static unsigned copies;
static NSString *copiedText = @"copied selection";
static NSString *copiedObjectType;
static BOOL copyExpires;

static void fakeCopy(pid_t pid) {
  copies++;
  assert(pid == 42);
  NSPasteboard *pasteboard = pasteboardProvider();
  [pasteboard clearContents];
  NSPasteboardItem *item = [NSPasteboardItem new];
  [item setString:copiedText forType:NSPasteboardTypeString];
  if (copiedObjectType)
    [item setData:[NSData dataWithBytes:"object" length:6] forType:copiedObjectType];
  assert([pasteboard writeObjects:@[item]]);
  if (copyExpires)
    atomic_fetch_add(&generation, 1);
}

@interface FixturePasteboard : NSObject
@property(nonatomic) NSMutableArray<NSPasteboardItem *> *fixtureItems;
@property(nonatomic) NSInteger fixtureChangeCount;
@end

@implementation FixturePasteboard
- (instancetype)init {
  self = [super init];
  if (self) {
    _fixtureItems = [NSMutableArray array];
    _fixtureChangeCount = 1;
  }
  return self;
}
- (NSArray<NSPasteboardItem *> *)pasteboardItems { return _fixtureItems.copy; }
- (NSInteger)changeCount { return _fixtureChangeCount; }
- (NSInteger)clearContents {
  [_fixtureItems removeAllObjects];
  _fixtureChangeCount++;
  return YES;
}
- (BOOL)writeObjects:(NSArray<id<NSPasteboardWriting>> *)objects {
  [_fixtureItems removeAllObjects];
  for (id<NSPasteboardWriting> object in objects)
    [_fixtureItems addObject:(NSPasteboardItem *)object];
  _fixtureChangeCount++;
  return YES;
}
- (BOOL)setString:(NSString *)string forType:(NSPasteboardType)type {
  NSPasteboardItem *item = [NSPasteboardItem new];
  [item setString:string forType:type];
  return [self writeObjects:@[item]];
}
- (NSString *)stringForType:(NSPasteboardType)type {
  return [_fixtureItems.firstObject stringForType:type];
}
- (NSData *)dataForType:(NSPasteboardType)type {
  return [_fixtureItems.firstObject dataForType:type];
}
@end

static NSPasteboard *fixturePasteboard;
static NSPasteboard *fixtureProvider(void) { return fixturePasteboard; }
static pid_t fixtureFrontmostPid(void) { return 42; }
static pid_t fixtureTargetPid(CGPoint point) { return 42; }

static void checkClipboardFallback(void) {
  FixturePasteboard *pasteboard = [FixturePasteboard new];
  NSPasteboard *(*originalProvider)(void) = pasteboardProvider;
  pid_t (*originalFrontmostProvider)(void) = frontmostPidProvider;
  fixturePasteboard = (NSPasteboard *)pasteboard;
  pasteboardProvider = fixtureProvider;
  frontmostPidProvider = fixtureFrontmostPid;
  NSPasteboard *fake = (NSPasteboard *)pasteboard;
  NSArray *original = snapshotPasteboard(fake);
  [fake clearContents];
  NSPasteboardItem *item = [NSPasteboardItem new];
  [item setString:@"original selection" forType:NSPasteboardTypeString];
  [item setData:[NSData dataWithBytes:"fixture" length:7]
         forType:@"com.imehc.mftp.fixture"];
  [fake writeObjects:@[item]];

  copySender = fakeCopy;
  id source = @"editor";
  attributes = @{@"AXRole": @"AXTextArea", @"AXSelectedTextRange": axRange(4),
                 @"AXFocusedUIElement": source};
  BOOL oversized = NO;
  assert([copySelection(42, source, &oversized, atomic_load(&generation)) isEqual:@"copied selection"]);
  assert(!oversized);
  assert([[fake stringForType:NSPasteboardTypeString]
      isEqual:@"original selection"]);
  NSData *restored = [fake dataForType:@"com.imehc.mftp.fixture"];
  assert([restored isEqualToData:[NSData dataWithBytes:"fixture" length:7]]);
  for (NSString *type in @[NSPasteboardTypePNG, NSPasteboardTypeFileURL, NSPasteboardTypePDF]) {
    copiedObjectType = type;
    assert(copySelection(42, source, &oversized, atomic_load(&generation)) == nil);
    assert(!oversized);
    assert([[fake stringForType:NSPasteboardTypeString] isEqual:@"original selection"]);
  }
  copiedObjectType = nil;
  for (NSString *text in @[@"", @"  \n", @"\u200b\ufffc", @"🐱★"]) {
    copiedText = text;
    assert(copySelection(42, source, &oversized, atomic_load(&generation)) == nil);
    assert(!oversized);
  }
  copiedText = @"copied selection";
  copyExpires = YES;
  assert(copySelection(42, source, &oversized, atomic_load(&generation)) == nil);
  assert([[fake stringForType:NSPasteboardTypeString] isEqual:@"original selection"]);
  copyExpires = NO;
  unsigned before = copies;
  for (NSDictionary *state in @[@{}, @{@"AXRole": @"AXTextArea"},
      @{@"AXRole": @"AXTextArea", @"AXSelectedTextRange": axRange(0)},
      @{@"AXRole": @"AXImage", @"AXSelectedTextRange": axRange(4)},
      @{@"AXRole": @"AXTextArea", @"AXSelectedTextRange": axRange(4), @"AXFocusedUIElement": @"other"}]) {
    attributes = state;
    assert(copySelection(42, source, &oversized, atomic_load(&generation)) == nil);
  }
  assert(copies == before);
  attributes = @{};
  copySender = postCopy;
  restorePasteboard(fake, original);
  pasteboardProvider = originalProvider;
  frontmostPidProvider = originalFrontmostProvider;
}

@interface FixtureSelectionPanel : NSObject
@property(getter=isVisible) BOOL visible;
@property BOOL ignoresMouseEvents;
@property NSRect frame;
@end
@implementation FixtureSelectionPanel
@end

static void checkPanelInteraction(void) {
  FixtureSelectionPanel *panel = [FixtureSelectionPanel new];
  panel.frame = NSMakeRect(10, 10, 46, 46);
  NSPoint inside = NSMakePoint(20, 20);
  assert(!panelContains((NSWindow *)panel, inside));
  panel.visible = YES;
  assert(panelContains((NSWindow *)panel, inside));
  panel.ignoresMouseEvents = YES;
  assert(!panelContains((NSWindow *)panel, inside));
  panel.ignoresMouseEvents = NO;
  assert(panelContains((NSWindow *)panel, inside));

  mouseOrigin = CGPointZero;
  assert(!selectionGesture(CGPointMake(30, 40), 2, YES));
  externalMouseDown = YES;
  assert(selectionGesture(CGPointMake(30, 40), 1, NO));
  assert(!selectionGesture(CGPointMake(30, 40), 1, NO));

  anchor = NSMakePoint(30, 40);
  fixedPosition = NSMakePoint(100, 150);
  dragPosition = NSMakePoint(190, 220);
  fixedPositionMode = YES;
  fixedPositionValid = YES;
  BOOL pinned;
  assert(NSEqualPoints(panelAnchor(NO, &pinned), anchor) && !pinned);
  assert(NSEqualPoints(panelAnchor(YES, &pinned), fixedPosition) && pinned);
  dragged = YES;
  assert(NSEqualPoints(panelAnchor(YES, &pinned), dragPosition) && pinned);
  assert(NSEqualPoints(panelAnchor(NO, &pinned), anchor) && !pinned);
}

static void onDismiss(int action, const char *text) {
  assert(action == Dismiss);
}

static void checkPositionModeChange(void) {
  BOOL pinned;
  anchor = NSMakePoint(30, 40);
  fixedPosition = NSMakePoint(100, 150);
  dragPosition = NSMakePoint(190, 220);
  fixedPositionMode = YES;
  fixedPositionValid = YES;
  dragged = YES;

  mftp_selection_set_position_mode(false);
  assert(!fixedPositionMode);
  assert(NSEqualPoints(panelAnchor(YES, &pinned), dragPosition) && pinned);
  mftp_selection_set_position_mode(true);
  assert(fixedPositionMode);
  assert(NSEqualPoints(panelAnchor(YES, &pinned), dragPosition) && pinned);

  mftp_selection_set_position_mode(false);
  callback = onDismiss;
  mftp_selection_discard();
  callback = NULL;
  assert(NSEqualPoints(panelAnchor(YES, &pinned), anchor) && !pinned);

  mftp_selection_set_position_mode(true);
  assert(NSEqualPoints(panelAnchor(YES, &pinned), fixedPosition) && pinned);
}

static unsigned pendingDismissals, serviceOffers;

static void onPendingEvent(int action, const char *text) {
  if (action == DismissPending) {
    pendingDismissals++;
    return;
  }
  assert(action == Service && text && strcmp(text, "new selection") == 0);
  serviceOffers++;
}

static void checkPinnedPanel(void) {
  unsigned long ticket = atomic_load(&generation);
  dispatch_block_t old = dispatch_block_create(0, ^{});
  pendingRead = old;
  externalMouseDown = YES;
  mftp_selection_set_pinned(true);
  assert(panelPinned);
  assert(!externalMouseDown && pendingRead == nil);
  assert(ticket != atomic_load(&generation) && dispatch_block_testcancel(old));

  callback = onPendingEvent;
  anchor = NSMakePoint(25, 50);
  pinnedPosition = NSMakePoint(120, 180);
  pinnedPositionValid = YES;
  BOOL positioned;
  setSelectionAnchor(NSMakePoint(300, 400));
  assert(NSEqualPoints(pendingAnchor, NSMakePoint(300, 400)));
  assert(NSEqualPoints(anchor, NSMakePoint(25, 50)));
  assert(NSEqualPoints(panelAnchor(YES, &positioned), pinnedPosition) && positioned);

  selectionDidActivate(42);
  assert(panelPinned && pendingDismissals == 1);
  FixturePasteboard *board = [FixturePasteboard new];
  [board setString:@"new selection" forType:NSPasteboardTypeString];
  [[MFTPTranslationServices new] translateSelection:(NSPasteboard *)board
                                           userData:nil error:NULL];
  assert(panelPinned && pendingDismissals == 2 && serviceOffers == 1);
  assert(NSEqualPoints(panelAnchor(YES, &positioned), pinnedPosition) && positioned);

  mftp_selection_set_pinned(false);
  assert(!panelPinned && !pinnedPositionValid);
  callback = onDismiss;
  selectionDidActivate(42);
  mftp_selection_set_pinned(true);
  mftp_selection_discard();
  assert(!panelPinned && !pinnedPositionValid);
  callback = NULL;
}

static void checkMonitorLifecycle(void) {
  // Stub both monitor operations in this test process. No events are observed.
  Method add = class_getClassMethod(
      NSEvent.class, @selector(addGlobalMonitorForEventsMatchingMask:handler:));
  Method remove =
      class_getClassMethod(NSEvent.class, @selector(removeMonitor:));
  IMP originalAdd = method_setImplementation(add, (IMP)addMonitor);
  IMP originalRemove = method_setImplementation(remove, (IMP)removeMonitor);
  callback = onDismiss;
  assert(!syncEnabled(YES, NO) && !mftp_selection_enabled());
  assert(!syncEnabled(NO, YES) && !mftp_selection_enabled());
  assert(starts == 0);
  failMonitor = YES;
  assert(!syncEnabled(YES, YES) && !mftp_selection_enabled());
  failMonitor = NO;
  assert(syncEnabled(YES, YES) && mftp_selection_enabled());
  assert(!syncEnabled(YES, YES) && starts == 2);
  assert(keyboardStarts == 1 && keyboardStops == 0);
  assert(syncEnabled(YES, NO) && !mftp_selection_enabled() && stops == 1);
  assert(!syncEnabled(YES, NO) && stops == 1);
  assert(syncEnabled(YES, YES) && mftp_selection_enabled() && starts == 3);
  paused = YES;
  assert(!syncEnabled(YES, YES) && !globalMonitor && stops == 2);
  paused = NO;
  assert(!syncEnabled(YES, YES) && globalMonitor && starts == 4);
  assert(syncEnabled(NO, YES) && !mftp_selection_enabled() && stops == 3);
  assert(!syncEnabled(NO, NO));
  assert(!syncEnabled(NO, YES) && starts == 4);
  assert(keyboardStarts == 3 && keyboardStops == 3);
  method_setImplementation(add, originalAdd);
  method_setImplementation(remove, originalRemove);
  callback = NULL;
}

static void checkTextAdmission(void) {
  AXUIElementRef element = (__bridge AXUIElementRef)@"editor";
  ReadStatus status;
  for (NSString *text in @[@"", @"  \n", @"\u200b\ufeff", @"\ufffc", @"🐱★！？"]) {
    attributes = @{@"AXSelectedText": text};
    assert(selectedText(element, &status) == nil);
    assert(status == ReadEmpty);
  }
  attributes = @{@"AXRole": @"AXTextArea", @"AXSelectedTextRange": axRange(4)};
  assert(selectedText(element, &status) == nil && status == ReadCopyable);
  attributes = @{@"AXRole": @"AXTextArea", @"AXSelectedTextRange": axRange(0)};
  assert(selectedText(element, &status) == nil && status == ReadEmpty);
  attributes = @{};
  assert(selectedText(element, &status) == nil && status == ReadUnknown);
  attributes = @{@"AXSelectedTextRange": axRange(32769), @"AXStringForRange": @" \n"};
  assert(selectedText(element, &status) == nil && status == ReadEmpty);
  attributes = @{@"AXSelectedTextRange": axRange(32769), @"AXStringForRange": @"文字"};
  assert(selectedText(element, &status) == nil && status == ReadOversized);
}

static NSString *readLeafFixture(CGPoint origin, BOOL keyboard, ReadStatus *status, id *source) {
  SelectionInput input = {
    .kind = keyboard ? SelectByKeyboard : SelectByDrag, .origin = origin, .end = origin,
    .releasedAt = DBL_MAX,
  };
  return readSelection(42, input, nil, status, source, NULL);
}

static void checkMouseTextOrigin(void) {
  ReadStatus status;
  id source;
  for (NSString *role in @[@"AXImage", @"AXButton", @"AXScrollBar", @"AXGroup"]) {
    hitNode = @"object";
    nodeAttributes = @{@42: @{@"AXFocusedUIElement": @"editor"},
                      @"editor": @{@"AXRole": @"AXTextArea", @"AXSelectedText": @"old text"},
                      @"object": @{@"AXRole": role, @"AXParent": @"editor"}};
    assert(readLeafFixture(CGPointZero, NO, &status, &source) == nil);
    assert(status == ReadEmpty && !source);
  }
  nodeAttributes = @{@42: @{@"AXFocusedUIElement": @"image"},
                    @"image": @{@"AXRole": @"AXImage", @"AXSelectedText": @"image name"}};
  assert(readLeafFixture(CGPointZero, YES, &status, &source) == nil);
  assert(status == ReadEmpty && !source);
  hitNode = @"text";
  nodeAttributes = @{@42: @{@"AXFocusedUIElement": @"editor"},
                    @"editor": @{@"AXRole": @"AXTextArea", @"AXSelectedText": @"new text",
                                 @"AXSelectedTextRange": axRange(8),
                                 @"AXBoundsForRange": axBounds(CGRectMake(0, 0, 60, 20))},
                    @"text": @{@"AXRole": @"AXStaticText", @"AXParent": @"editor"}};
  assert([readLeafFixture(CGPointZero, NO, &status, &source) isEqual:@"new text"]);
  assert(readLeafFixture(CGPointMake(100, 100), NO, &status, &source) == nil);
  assert(status == ReadEmpty && !source);
  hitNode = @"unrelated";
  nodeAttributes = @{@42: @{@"AXFocusedUIElement": @"editor"},
                    @"editor": @{@"AXRole": @"AXTextArea", @"AXSelectedText": @"old text"},
                    @"unrelated": @{@"AXRole": @"AXStaticText"}};
  assert(readLeafFixture(CGPointZero, NO, &status, &source) == nil && !source);
  assert([readLeafFixture(CGPointZero, YES, &status, &source) isEqual:@"old text"]);
  nodeAttributes = nil;
  hitNode = nil;
}

#import "selection-web-area.h"
#import "selection-keyboard.h"

static unsigned webOffers;
static void onWebOffer(int action, const char *text) {
  if (action == Dismiss)
    return;
  assert(action == Selected && text && strcmp(text, "word") == 0);
  webOffers++;
}

static void checkWebClickSequence(void) {
  pid_t (*originalPid)(void) = frontmostPidProvider;
  pid_t (*originalTargetPid)(CGPoint) = targetPidProvider;
  frontmostPidProvider = fixtureFrontmostPid;
  targetPidProvider = fixtureTargetPid;
  fixtureParameterized = fixtureWebParameter;
  callback = onWebOffer;
  enabled = YES;
  reader = dispatch_queue_create("fixture.web.selection", DISPATCH_QUEUE_SERIAL);
  fixtureSetWebText(@"word");
  NSString *doc = @"web document";
  CGPoint middle = CGPointMake(15, 5);
  fixtureSetWebRange(doc, YES, NSMakeRange(0, 0));
  beginMouseSelection(middle, 1);
  dispatch_sync(reader, ^{});
  MFTPSelectionPress *first = mousePress;
  assert(first && first.pid == 42 && [first sampleForElement:(__bridge AXUIElementRef)doc] != nil);

  // Mid-drag activation of the target app must keep the active press baseline intact.
  externalMouseDown = YES;
  unsigned long ticketBeforeActivate = atomic_load(&generation);
  selectionDidActivate(42);
  assert(mousePress == first && atomic_load(&generation) == ticketBeforeActivate);
  externalMouseDown = NO;

  // The browser has already selected the word when AppKit reports click two.
  fixtureSetWebRange(doc, YES, NSMakeRange(0, 4));
  beginMouseSelection(middle, 2);
  assert(mousePress == first);
  externalMouseDown = YES;
  SelectionInputKind kind = selectionGesture(middle, 2, NO);
  assert(kind == SelectByClicks && !externalMouseDown);
  SelectionInput input = {kind, middle, middle, NSProcessInfo.processInfo.systemUptime};
  scheduleRead(42, nil, nil, input, first, NSZeroPoint, atomic_load(&generation),
               SelectionAXDefault, 0);

  // Starting a new read invalidates the pending result even for the same range.
  dispatch_block_t old = pendingRead;
  cancelSelectionRead();
  assert(!mousePress && dispatch_block_testcancel(old));
  fixtureSetWebRange(doc, YES, NSMakeRange(0, 0));
  beginMouseSelection(CGPointMake(5, 5), 1);
  dispatch_sync(reader, ^{});
  fixtureSetWebRange(doc, YES, NSMakeRange(0, 4));
  externalMouseDown = YES;
  CGPoint end = CGPointMake(35, 5);
  kind = selectionGesture(end, 1, NO);
  assert(kind == SelectByDrag);
  input = (SelectionInput){kind, mouseOrigin, end, NSProcessInfo.processInfo.systemUptime};
  scheduleRead(42, nil, nil, input, mousePress, NSZeroPoint, atomic_load(&generation),
               SelectionAXDefault, 0);
  NSTimeInterval limit = NSProcessInfo.processInfo.systemUptime + 3;
  while (!webOffers && NSProcessInfo.processInfo.systemUptime < limit)
    CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.01, false);
  assert(webOffers == 1 && !pendingRead);

  cancelSelectionRead();
  enabled = NO;
  callback = NULL;
  reader = nil;
  fixtureParameterized = NULL;
  frontmostPidProvider = originalPid;
  targetPidProvider = originalTargetPid;
  nodeAttributes = nil;
  hitNode = nil;
  fixtureFrames = nil;
  fixtureWebText = nil;
}

static void checkBundleDetection(void) {
  assert(detectBundleAXMode(@"com.microsoft.edgemac", nil) == SelectionAXChromium);
  assert(detectBundleAXMode(@"com.citrolabs.ego.lite", nil) == SelectionAXChromium);
  assert(detectBundleAXMode(@"com.google.Chrome", nil) == SelectionAXChromium);
  assert(detectBundleAXMode(@"com.microsoft.VSCode", nil) == SelectionAXElectron);
  assert(detectBundleAXMode(@"com.apple.Notes", nil) == SelectionAXDefault);

  NSFileManager *fm = NSFileManager.defaultManager;
  NSString *base = [NSTemporaryDirectory()
      stringByAppendingPathComponent:[NSString stringWithFormat:@"mftp-bundle-detect-%@",
                                                                NSUUID.UUID.UUIDString]];
  NSString *electronApp = [base stringByAppendingPathComponent:@"FakeElectron.app"];
  NSString *chromiumApp = [base stringByAppendingPathComponent:@"FakeChromium.app"];
  NSString *nativeApp = [base stringByAppendingPathComponent:@"FakeNative.app"];
  assert([fm createDirectoryAtPath:[electronApp stringByAppendingPathComponent:
                                                    @"Contents/Frameworks/Electron Framework.framework"]
         withIntermediateDirectories:YES attributes:nil error:nil]);
  NSString *chromiumRes =
      [chromiumApp stringByAppendingPathComponent:
                       @"Contents/Frameworks/Custom Framework.framework/Versions/Current/Resources"];
  assert([fm createDirectoryAtPath:chromiumRes withIntermediateDirectories:YES attributes:nil error:nil]);
  assert([[NSData data] writeToFile:[chromiumRes stringByAppendingPathComponent:@"icudtl.dat"]
                         atomically:YES]);
  assert([fm createDirectoryAtPath:[nativeApp stringByAppendingPathComponent:@"Contents"]
         withIntermediateDirectories:YES attributes:nil error:nil]);

  assert(detectBundleAXMode(@"com.example.unknown1", [NSURL fileURLWithPath:electronApp]) ==
         SelectionAXElectron);
  assert(detectBundleAXMode(@"com.example.unknown2", [NSURL fileURLWithPath:chromiumApp]) ==
         SelectionAXChromium);
  assert(detectBundleAXMode(@"com.example.unknown3", [NSURL fileURLWithPath:nativeApp]) ==
         SelectionAXDefault);
  [fm removeItemAtPath:base error:nil];
}

int main(void) {
  @autoreleasepool {
    checkClipboardFallback();
    checkTextAdmission();
    checkMouseTextOrigin();
    checkWebAreaSelections();
    checkWebClickSequence();
    checkKeyboardExtension();
    checkMonitorLifecycle();
    checkPanelInteraction();
    checkPositionModeChange();
    checkPinnedPanel();
    AXUIElementRef element = (__bridge AXUIElementRef) @"fixture";
    NSMutableDictionary *page = [@{
      @"AXSelectedTextRange" : axRange(0),
      @"AXSelectedText" : @"",
      @"AXSelectedTextMarkerRange" : @"document marker",
      @"AXStringForTextMarkerRange" : @"a cross-node selection"
    } mutableCopy];
    attributes = page;
    ReadStatus status;
    assert([selectedText(element, &status) isEqual:@"a cross-node selection"]);
    page[@"AXSubrole"] = (__bridge NSString *)kAXSecureTextFieldSubrole;
    assert(selectedText(element, &status) == nil);
    [page removeObjectForKey:@"AXSubrole"];
    page[@"AXSelectedTextRange"] = axRange(32769);
    assert(selectedText(element, &status) == nil && status != ReadOversized);
    attributes = @{@"AXSelectedText" : [@"" stringByPaddingToLength:10923 withString:@"译" startingAtIndex:0]};
    assert(selectedText(element, &status) == nil && status == ReadOversized);
    attributes = @{@"AXSelectedText" : [@"" stringByPaddingToLength:32768 withString:@"x" startingAtIndex:0]};
    assert(selectedText(element, &status).length == 32768 && status == ReadText);
    attributes =
        @{@"AXSelectedTextRange" : axRange(4), @"AXStringForRange" : @"text"};
    assert([selectedText(element, &status) isEqual:@"text"]);
    attributes = @{};
    assert(selectedText(element, &status) == nil);

    checkBundleDetection();
    modeRequests = [NSMutableArray array];
    prepareAXApp(42, SelectionAXChromium);
    prepareAXApp(42, SelectionAXChromium);
    prepareAXApp(0, SelectionAXDefault);
    assert(([modeRequests isEqual:@[ @"AXEnhancedUserInterface=1", @"AXEnhancedUserInterface=0" ]]));
    [modeRequests removeAllObjects];
    prepareAXApp(42, SelectionAXElectron);
    prepareAXApp(42, SelectionAXElectron);
    prepareAXApp(0, SelectionAXDefault);
    assert(([modeRequests isEqual:@[
      @"AXEnhancedUserInterface=1",
      @"AXManualAccessibility=1",
      @"AXManualAccessibility=0",
      @"AXEnhancedUserInterface=0",
    ]]));
    attributes = @{@"AXEnhancedUserInterface" : @YES, @"AXManualAccessibility" : @YES};
    [modeRequests removeAllObjects];
    prepareAXApp(42, SelectionAXElectron);
    prepareAXApp(0, SelectionAXDefault);
    assert(modeRequests.count == 0);
  }
}
