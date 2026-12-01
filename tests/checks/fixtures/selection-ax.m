#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#include <assert.h>
#include <string.h>
#import <objc/runtime.h>

// Exercise the native reader with in-memory AX responses. No source app,
// accessibility permission or system preferences are needed.
static NSDictionary *attributes;
static NSMutableArray<NSNumber *> *modeRequests;
static AXError copyAttribute(AXUIElementRef element, CFStringRef key,
                             CFTypeRef *value) {
  id result = attributes[(__bridge NSString *)key];
  if (!result)
    return kAXErrorNoValue;
  *value = CFBridgingRetain(result);
  return kAXErrorSuccess;
}

static AXError copyParameterized(AXUIElementRef element, CFStringRef key,
                                 CFTypeRef range, CFTypeRef *value) {
  if (CFEqual(key, CFSTR("AXStringForTextMarkerRange")))
    assert(CFEqual(range, CFSTR("document marker")));
  else
    assert(CFEqual(key, kAXStringForRangeParameterizedAttribute) &&
           CFGetTypeID(range) == AXValueGetTypeID());
  return copyAttribute(element, key, value);
}

static AXUIElementRef fakeApp(pid_t pid) {
  assert(pid == 42);
  return (AXUIElementRef)CFBridgingRetain(@(pid));
}

static AXError setAttribute(AXUIElementRef element, CFStringRef key,
                            CFTypeRef value) {
  assert(CFEqual(key, CFSTR("AXEnhancedUserInterface")));
  [modeRequests addObject:(__bridge NSNumber *)value];
  return kAXErrorSuccess;
}

#define AXUIElementCopyAttributeValue copyAttribute
#define AXUIElementCopyParameterizedAttributeValue copyParameterized
#define AXUIElementSetAttributeValue setAttribute
#define AXUIElementCreateApplication fakeApp
#define AXUIElementSetMessagingTimeout(element, timeout) ((void)0)
#import "../../../src-tauri/src/modules/translation/selection/Selection.m"

static id axRange(CFIndex length) {
  CFRange range = CFRangeMake(0, length);
  return CFBridgingRelease(AXValueCreate(kAXValueCFRangeType, &range));
}

static unsigned starts, stops, keyboardStarts, keyboardStops;
static BOOL failMonitor;

static id addMonitor(id self, SEL cmd, NSEventMask mask,
                     void (^handler)(NSEvent *)) {
  if (mask == NSEventMaskKeyDown) {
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

static void fakeCopy(pid_t pid) {
  assert(pid == 42);
  NSPasteboard *pasteboard = pasteboardProvider();
  [pasteboard clearContents];
  BOOL written = [pasteboard setString:@"copied selection"
                                forType:NSPasteboardTypeString];
  assert(written);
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
  BOOL oversized = NO;
  assert([copySelection(42, &oversized, atomic_load(&generation)) isEqual:@"copied selection"]);
  assert(!oversized);
  assert([[fake stringForType:NSPasteboardTypeString]
      isEqual:@"original selection"]);
  NSData *restored = [fake dataForType:@"com.imehc.mftp.fixture"];
  assert([restored isEqualToData:[NSData dataWithBytes:"fixture" length:7]]);
  copySender = postCopy;
  restorePasteboard(fake, original);
  pasteboardProvider = originalProvider;
  frontmostPidProvider = originalFrontmostProvider;
}

static void checkPanelInteraction(void) {
  mouseDown = CGPointZero;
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

int main(void) {
  @autoreleasepool {
    checkClipboardFallback();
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
    BOOL oversized = NO;
    assert([selectedText(element, &oversized) isEqual:@"a cross-node selection"]);
    page[@"AXSubrole"] = (__bridge NSString *)kAXSecureTextFieldSubrole;
    assert(selectedText(element, &oversized) == nil);
    [page removeObjectForKey:@"AXSubrole"];
    page[@"AXSelectedTextRange"] = axRange(32769);
    assert(selectedText(element, &oversized) == nil && oversized);
    attributes = @{@"AXSelectedText" : [@"" stringByPaddingToLength:10923 withString:@"译" startingAtIndex:0]};
    assert(selectedText(element, &oversized) == nil && oversized);
    attributes = @{@"AXSelectedText" : [@"" stringByPaddingToLength:32768 withString:@"x" startingAtIndex:0]};
    assert(selectedText(element, &oversized).length == 32768 && !oversized);
    attributes =
        @{@"AXSelectedTextRange" : axRange(4), @"AXStringForRange" : @"text"};
    assert([selectedText(element, &oversized) isEqual:@"text"]);
    attributes = @{};
    assert(selectedText(element, &oversized) == nil);

    modeRequests = [NSMutableArray array];
    prepareChromium(42);
    prepareChromium(42);
    prepareChromium(0);
    assert(([modeRequests isEqual:@[ @YES, @NO ]]));
    attributes = @{@"AXEnhancedUserInterface" : @YES};
    [modeRequests removeAllObjects];
    prepareChromium(42);
    prepareChromium(0);
    assert(modeRequests.count == 0);
  }
}
