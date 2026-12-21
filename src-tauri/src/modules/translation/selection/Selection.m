// AppKit callbacks and panel geometry are confined to the main thread.
#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#import <Carbon/Carbon.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

typedef void (*SelectionCallback)(int action, const char *text);
enum { Dismiss, Selected, Service, OpenMain, Quit, StatusChanged,
       Oversized, KeyboardSelected, KeyboardOversized, DismissPending, DismissImmediately };
static const NSUInteger selectionLimit = 32 * 1024;
static SelectionCallback callback;
static NSPoint anchor, mouseOrigin, fixedPosition, dragPosition;
static NSPoint positionedOrigin, pendingAnchor, pinnedPosition;
static BOOL externalMouseDown;
static id moveObserver, screenObserver;
static BOOL dragged, measuringPanel, expandedPanel;
static unsigned panelHeight, moveRevision;
static id globalMonitor, globalKeyMonitor, localMonitor, activationObserver;
static NSStatusItem *statusItem;
static NSImage *menuBarIcon;
static NSWindow *__weak resultPanel;
static NSWindow *__weak pendingPanel;
static BOOL enabled, paused, fixedPositionMode, fixedPositionValid;
static BOOL handedOff, panelPinned, pinnedPositionValid;
static _Atomic unsigned long generation;
static dispatch_queue_t reader;
static dispatch_block_t pendingRead;
static NSArray<NSString *> *menuLabels;
static NSString *const enableKey = @"MFTPSelectionTranslationEnabled";
static NSString *const fixedXKey = @"MFTPSelectionTranslationFixedX";
static NSString *const fixedYKey = @"MFTPSelectionTranslationFixedY";

bool mftp_selection_enabled(void) { return enabled; }
bool mftp_selection_paused(void) { return paused; }

static id attribute(AXUIElementRef element, CFStringRef key) {
  CFTypeRef value = NULL;
  if (!element ||
      AXUIElementCopyAttributeValue(element, key, &value) != kAXErrorSuccess)
    return nil;
  return CFBridgingRelease(value);
}

static id parameterized(AXUIElementRef element, CFStringRef key, id argument) {
  CFTypeRef value = NULL;
  if (!argument || AXUIElementCopyParameterizedAttributeValue(
                       element, key, (__bridge CFTypeRef)argument, &value) !=
                       kAXErrorSuccess)
    return nil;
  return CFBridgingRelease(value);
}

static BOOL oversizedText(id text) {
  return [text isKindOfClass:NSString.class] &&
         [text lengthOfBytesUsingEncoding:NSUTF8StringEncoding] > selectionLimit;
}

static BOOL hasText(id text) {
  if (![text isKindOfClass:NSString.class] || [text length] == 0)
    return NO;
  unichar nul = 0;
  if ([text rangeOfString:[NSString stringWithCharacters:&nul length:1]].location != NSNotFound)
    return NO;
  return [text rangeOfCharacterFromSet:NSCharacterSet.alphanumericCharacterSet].location != NSNotFound;
}

static BOOL secure(AXUIElementRef element) {
  return [attribute(element, kAXSubroleAttribute)
      isEqual:(__bridge NSString *)kAXSecureTextFieldSubrole];
}

static BOOL textRole(id role) {
  return [@[(__bridge NSString *)kAXStaticTextRole,
            (__bridge NSString *)kAXTextFieldRole,
            (__bridge NSString *)kAXTextAreaRole,
            @"AXLink"] containsObject:role ?: @""];
}

static BOOL selectedRange(id value, CFRange *bounds) {
  return value && CFGetTypeID((__bridge CFTypeRef)value) == AXValueGetTypeID() &&
         AXValueGetValue((__bridge AXValueRef)value, kAXValueCFRangeType, bounds) &&
         bounds->location >= 0 && bounds->length >= 0 &&
         bounds->location <= LONG_MAX - bounds->length;
}

typedef enum { ReadUnknown, ReadEmpty, ReadCopyable, ReadText, ReadOversized } ReadStatus;

// A positive text range is evidence for copying; a role or a drag alone is not.
static id copyRange(AXUIElementRef element) {
  if (!element || secure(element) || !textRole(attribute(element, kAXRoleAttribute)))
    return nil;
  id range = attribute(element, kAXSelectedTextRangeAttribute);
  CFRange bounds;
  return selectedRange(range, &bounds) && bounds.length > 0 ? range : nil;
}

#import "WebSelection.h"
static MFTPSelectionPress *mousePress;
static MFTPSelectionPress *shiftPress;
static unsigned short navigationKey;
// Track only the two range-verified gestures until the icon expands or is dismissed.
static BOOL trackingRangeSelection;

// Read only the selected range. Never request the control's full value.
static NSString *selectedText(AXUIElementRef element, ReadStatus *status) {
  *status = ReadUnknown;
  if (!element || secure(element)) {
    *status = ReadEmpty;
    return nil;
  }
  id range = attribute(element, kAXSelectedTextRangeAttribute);
  CFRange bounds = CFRangeMake(0, 0);
  BOOL validRange = selectedRange(range, &bounds);
  BOOL rangeTooLong = validRange && (NSUInteger)bounds.length > selectionLimit;
  id text;
  if (rangeTooLong) {
    // Verify text in a bounded prefix before admitting an oversized selection.
    CFRange prefix = CFRangeMake(bounds.location, selectionLimit);
    id probe = CFBridgingRelease(AXValueCreate(kAXValueCFRangeType, &prefix));
    text = parameterized(element, kAXStringForRangeParameterizedAttribute, probe);
  } else {
    text = attribute(element, kAXSelectedTextAttribute);
    if (![text isKindOfClass:NSString.class] || [text length] == 0) {
      if (validRange && bounds.length > 0)
        text = parameterized(element, kAXStringForRangeParameterizedAttribute, range);
      // A collapsed control range and a non-empty document marker can coexist.
      if (![text isKindOfClass:NSString.class] || [text length] == 0) {
        id marker = attribute(element, CFSTR("AXSelectedTextMarkerRange"));
        if (marker && !markerRangeCollapsed(marker)) {
          CFRange markerOffsets;
          if (markerRangeOffsets(element, marker, &markerOffsets) &&
              (NSUInteger)markerOffsets.length > selectionLimit) {
            rangeTooLong = YES;
            id prefixMarker = markerRangePrefix(element, markerOffsets);
            text = parameterized(element, CFSTR("AXStringForTextMarkerRange"), prefixMarker);
          } else {
            id marked = parameterized(element, CFSTR("AXStringForTextMarkerRange"), marker);
            if (marked)
              text = marked;
          }
        }
      }
    }
  }
  if ([text isKindOfClass:NSString.class]) {
    *status = !hasText(text) ? ReadEmpty
              : rangeTooLong || oversizedText(text) ? ReadOversized : ReadText;
    return *status == ReadText ? text : nil;
  }
  if (validRange)
    *status = bounds.length == 0 ? ReadEmpty
                : copyRange(element) ? ReadCopyable : ReadUnknown;
  return nil;
}

// Chromium and Electron build their renderer AX trees asynchronously. Balance
// AXEnhancedUserInterface / AXManualAccessibility once per foreground session on
// the serial AX reader.
static AXUIElementRef chromiumApp;
static pid_t chromiumPid;
static SelectionAXMode chromiumMode;
static BOOL chromiumRequested;
static BOOL manualAccessibilityRequested;

static void prepareAXApp(pid_t pid, SelectionAXMode mode) {
  if (pid <= 0 || mode == SelectionAXDefault) {
    pid = 0;
    mode = SelectionAXDefault;
  }
  if (pid == chromiumPid && mode == chromiumMode)
    return;
  CFStringRef enhancedKey = CFSTR("AXEnhancedUserInterface");
  CFStringRef manualKey = CFSTR("AXManualAccessibility");
  if (chromiumApp) {
    if (manualAccessibilityRequested)
      AXUIElementSetAttributeValue(chromiumApp, manualKey, kCFBooleanFalse);
    if (chromiumRequested)
      AXUIElementSetAttributeValue(chromiumApp, enhancedKey, kCFBooleanFalse);
    CFRelease(chromiumApp);
    chromiumApp = NULL;
  }
  chromiumPid = pid;
  chromiumMode = mode;
  chromiumRequested = NO;
  manualAccessibilityRequested = NO;
  if (pid > 0) {
    chromiumApp = AXUIElementCreateApplication(pid);
    AXUIElementSetMessagingTimeout(chromiumApp, 0.25);
    if (![attribute(chromiumApp, enhancedKey) isEqual:@YES])
      chromiumRequested =
          AXUIElementSetAttributeValue(chromiumApp, enhancedKey, kCFBooleanTrue) == kAXErrorSuccess;
    if (mode == SelectionAXElectron && ![attribute(chromiumApp, manualKey) isEqual:@YES])
      manualAccessibilityRequested =
          AXUIElementSetAttributeValue(chromiumApp, manualKey, kCFBooleanTrue) == kAXErrorSuccess;
  }
}

static void updateBrowser(void) {
  NSRunningApplication *app = NSWorkspace.sharedWorkspace.frontmostApplication;
  BOOL active = enabled && !paused && app &&
                app.processIdentifier > 0 &&
                app.processIdentifier != NSProcessInfo.processInfo.processIdentifier;
  pid_t pid = active ? app.processIdentifier : 0;
  NSString *bundleId = active ? app.bundleIdentifier : nil;
  NSURL *bundleURL = active ? app.bundleURL : nil;
  dispatch_async(reader, ^{
    SelectionAXMode mode = active ? detectBundleAXMode(bundleId, bundleURL) : SelectionAXDefault;
    prepareAXApp(mode != SelectionAXDefault ? pid : 0, mode);
  });
}

static void appendUniqueAncestry(NSMutableArray *candidates, id startNode, BOOL *sawSecure) {
  id node = startNode;
  for (unsigned depth = 0; node && depth < 32; depth++) {
    AXUIElementRef element = (__bridge AXUIElementRef)node;
    AXUIElementSetMessagingTimeout(element, 0.15);
    if (secure(element)) {
      if (sawSecure)
        *sawSecure = YES;
      return;
    }
    id role = attribute(element, kAXRoleAttribute);
    if ([role isEqual:(__bridge NSString *)kAXWindowRole] ||
        [role isEqual:(__bridge NSString *)kAXApplicationRole])
      break;
    BOOL seen = NO;
    for (id existing in candidates) {
      if (CFEqual((__bridge CFTypeRef)existing, element)) {
        seen = YES;
        break;
      }
    }
    if (seen)
      break;
    [candidates addObject:node];
    node = attribute(element, kAXParentAttribute);
  }
}

static BOOL keyboardTextElement(AXUIElementRef element) {
  id role = attribute(element, kAXRoleAttribute);
  return textRole(role) || [role isEqual:@"AXWebArea"];
}

// Keep each observed range separate until the main thread accepts its generation.
static NSString *readKeyExtension(AXUIElementRef element, MFTPSelectionPress *before,
                                  NSTimeInterval releasedAt, ReadStatus *status,
                                  MFTPSelectionSample **observed) {
  MFTPSelectionSample *start = [before sampleForElement:element];
  if (!start.known || before.sampledAt <= 0 || before.sampledAt > releasedAt)
    return nil;
  MFTPSelectionSample *end = sampleElementSelection(element, nil, YES);
  if (!end.known)
    return nil;
  if (observed)
    *observed = end;
  if (end.empty || !samplesDiffer(start, end)) {
    *status = ReadEmpty;
    return nil;
  }
  NSString *text = selectedText(element, status);
  if (*status == ReadCopyable)
    *status = ReadUnknown;
  return text;
}

static NSString *readSelection(pid_t pid, SelectionInput input, MFTPSelectionPress *before,
                               ReadStatus *status, id *copySource, MFTPSelectionSample **observed) {
  *status = ReadUnknown;
  *copySource = nil;
  BOOL keyboard = keyboardInput(input.kind);
  AXUIElementRef app = AXUIElementCreateApplication(pid);
  if (!app)
    return nil;
  AXUIElementSetMessagingTimeout(app, 0.15);
  AXUIElementRef originHitRef = NULL;
  AXUIElementRef endHitRef = NULL;
  if (!keyboard) {
    AXUIElementCopyElementAtPosition(app, input.origin.x, input.origin.y, &originHitRef);
    if (!CGPointEqualToPoint(input.origin, input.end))
      AXUIElementCopyElementAtPosition(app, input.end.x, input.end.y, &endHitRef);
  }
  id focused = attribute(app, kAXFocusedUIElementAttribute);
  CFRelease(app);

  id originHit = CFBridgingRelease(originHitRef);
  id endHit = CFBridgingRelease(endHitRef);
  if (focused)
    AXUIElementSetMessagingTimeout((__bridge AXUIElementRef)focused, 0.15);
  if (secure((__bridge AXUIElementRef)focused)) {
    *status = ReadEmpty;
    return nil;
  }

  if (keyboard) {
    if (!focused)
      return nil;
    AXUIElementRef element = (__bridge AXUIElementRef)focused;
    if (!keyboardTextElement(element)) {
      *status = ReadEmpty;
      return nil;
    }
    if (input.kind == SelectByKeyExtension)
      return readKeyExtension(element, before, input.releasedAt, status, observed);
    ReadStatus next;
    NSString *text = selectedText(element, &next);
    if (next == ReadText || next == ReadOversized) {
      *status = next;
      return text;
    }
    if (next == ReadCopyable) {
      *copySource = focused;
      *status = ReadCopyable;
    } else if (next == ReadEmpty) {
      *status = ReadEmpty;
    }
    return nil;
  }

  if (originHit) {
    AXUIElementRef originEl = (__bridge AXUIElementRef)originHit;
    AXUIElementSetMessagingTimeout(originEl, 0.15);
    if (secure(originEl) || isExcludedControl(originEl)) {
      *status = ReadEmpty;
      return nil;
    }
  }
  if (endHit) {
    AXUIElementRef endEl = (__bridge AXUIElementRef)endHit;
    AXUIElementSetMessagingTimeout(endEl, 0.15);
    if (secure(endEl)) {
      *status = ReadEmpty;
      return nil;
    }
  }

  NSMutableArray *candidates = [NSMutableArray array];
  BOOL sawSecure = NO;
  if (originHit)
    appendUniqueAncestry(candidates, originHit, &sawSecure);
  if (sawSecure) {
    *status = ReadEmpty;
    return nil;
  }
  if (endHit && (!originHit || !CFEqual((__bridge CFTypeRef)originHit, (__bridge CFTypeRef)endHit))) {
    AXUIElementRef endEl = (__bridge AXUIElementRef)endHit;
    if (!isExcludedControl(endEl) &&
        (!originHit || sameWindow((__bridge AXUIElementRef)originHit, endEl) ||
         (!windowOfElement((__bridge AXUIElementRef)originHit) && !windowOfElement(endEl)))) {
      appendUniqueAncestry(candidates, endHit, &sawSecure);
      if (sawSecure) {
        *status = ReadEmpty;
        return nil;
      }
    }
  }

  // Electron/Monaco editors (e.g. VS Code) render visual lines in DOM groups while keeping
  // the real selection on a hidden focused AXTextArea inside the same window.
  if (focused && (!originHit || sameWindow((__bridge AXUIElementRef)originHit,
                                           (__bridge AXUIElementRef)focused))) {
    id focusedRole = attribute((__bridge AXUIElementRef)focused, kAXRoleAttribute);
    if (textRole(focusedRole) || [focusedRole isEqual:@"AXWebArea"]) {
      BOOL seen = NO;
      for (id existing in candidates) {
        if (CFEqual((__bridge CFTypeRef)existing, (__bridge CFTypeRef)focused)) {
          seen = YES;
          break;
        }
      }
      if (!seen)
        [candidates addObject:focused];
    }
  }

  for (id item in candidates) {
    AXUIElementRef element = (__bridge AXUIElementRef)item;
    ReadStatus next;
    NSString *text = selectedText(element, &next);
    if (next == ReadText || next == ReadOversized) {
      if (!selectionConfirmed(element, input, before, text)) {
        *status = ReadEmpty;
        continue;
      }
      *status = next;
      return text;
    }
    if (next == ReadCopyable && input.kind != SelectByShortDrag && focused &&
        CFEqual((__bridge CFTypeRef)item, (__bridge CFTypeRef)focused)) {
      if (!selectionConfirmed(element, input, before, nil)) {
        *status = ReadEmpty;
        continue;
      }
      *copySource = item;
      *status = ReadCopyable;
    } else if (*status != ReadCopyable && next == ReadEmpty) {
      *status = ReadEmpty;
    }
  }
  return nil;
}

static void postCopy(pid_t pid) {
  CGEventRef down = CGEventCreateKeyboardEvent(NULL, (CGKeyCode)8, true);
  CGEventRef up = CGEventCreateKeyboardEvent(NULL, (CGKeyCode)8, false);
  if (!down || !up) {
    if (down)
      CFRelease(down);
    if (up)
      CFRelease(up);
    return;
  }
  CGEventSetFlags(down, kCGEventFlagMaskCommand);
  CGEventSetFlags(up, kCGEventFlagMaskCommand);
  CGEventPostToPid(pid, down);
  CGEventPostToPid(pid, up);
  CFRelease(down);
  CFRelease(up);
}

// The fixture replaces this sender so the clipboard fallback can be tested
// without sending a key event to another process.
static void (*copySender)(pid_t) = postCopy;
static NSPasteboard *selectionPasteboard(void) {
  return NSPasteboard.generalPasteboard;
}
static NSPasteboard *(*pasteboardProvider)(void) = selectionPasteboard;
static pid_t frontmostPid(void) {
  return NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier;
}
static pid_t (*frontmostPidProvider)(void) = frontmostPid;

static pid_t targetPidAtPoint(CGPoint point) {
  AXUIElementRef system = AXUIElementCreateSystemWide();
  if (system) {
    AXUIElementSetMessagingTimeout(system, 0.08);
    AXUIElementRef hit = NULL;
    pid_t pid = 0;
    if (AXUIElementCopyElementAtPosition(system, point.x, point.y, &hit) == kAXErrorSuccess &&
        hit) {
      AXUIElementGetPid(hit, &pid);
      CFRelease(hit);
    }
    CFRelease(system);
    if (pid > 0)
      return pid;
  }
  return frontmostPidProvider();
}
static pid_t (*targetPidProvider)(CGPoint) = targetPidAtPoint;

static NSArray<NSDictionary<NSString *, NSData *> *> *snapshotPasteboard(
    NSPasteboard *pasteboard) {
  NSMutableArray *items = [NSMutableArray array];
  for (NSPasteboardItem *item in pasteboard.pasteboardItems) {
    NSMutableDictionary *data = [NSMutableDictionary dictionary];
    for (NSString *type in item.types) {
      NSData *value = [item dataForType:type];
      if (value)
        data[type] = value;
    }
    if (data.count)
      [items addObject:data];
  }
  return items;
}

static void restorePasteboard(
    NSPasteboard *pasteboard,
    NSArray<NSDictionary<NSString *, NSData *> *> *items) {
  [pasteboard clearContents];
  NSMutableArray<NSPasteboardItem *> *restored = [NSMutableArray array];
  for (NSDictionary<NSString *, NSData *> *data in items) {
    NSPasteboardItem *item = [NSPasteboardItem new];
    [data enumerateKeysAndObjectsUsingBlock:^(NSString *type, NSData *value,
                                              BOOL *stop __unused) {
      [item setData:value forType:type];
    }];
    [restored addObject:item];
  }
  if (restored.count)
    [pasteboard writeObjects:restored];
}

static BOOL sameFocusedRange(pid_t pid, id source, id range) {
  AXUIElementRef app = AXUIElementCreateApplication(pid);
  AXUIElementSetMessagingTimeout(app, 0.15);
  id focused = attribute(app, kAXFocusedUIElementAttribute);
  CFRelease(app);
  id current = copyRange((__bridge AXUIElementRef)source);
  return focused && current && CFEqual((__bridge CFTypeRef)focused, (__bridge CFTypeRef)source) &&
         CFEqual((__bridge CFTypeRef)range, (__bridge CFTypeRef)current);
}

static NSString *pasteboardText(NSPasteboard *pasteboard) {
  for (NSPasteboardItem *item in pasteboard.pasteboardItems) {
    for (NSString *type in item.types) {
      if ([NSImage.imageTypes containsObject:type] ||
          [@[NSPasteboardTypeFileURL, NSPasteboardTypePDF, NSPasteboardTypeRTFD,
             @"NSFilenamesPboardType", @"com.apple.pasteboard.promised-file-url",
             @"com.apple.pasteboard.promised-file-content-type"] containsObject:type])
        return nil;
    }
  }
  NSString *text = [pasteboard stringForType:NSPasteboardTypeString];
  return hasText(text) ? text : nil;
}

static NSString *copySelection(pid_t pid, id source, BOOL *oversized, unsigned long ticket) {
  if (oversized)
    *oversized = NO;
  id range = copyRange((__bridge AXUIElementRef)source);
  if (!range || !sameFocusedRange(pid, source, range))
    return nil;
  NSPasteboard *pasteboard = pasteboardProvider();
  if (frontmostPidProvider() != pid)
    return nil;
  NSArray *saved = nil;
  NSInteger before = 0;
  for (unsigned attempt = 0; attempt < 3; attempt++) {
    before = pasteboard.changeCount;
    saved = snapshotPasteboard(pasteboard);
    if (pasteboard.changeCount == before)
      break;
  }
  if (pasteboard.changeCount != before || ticket != atomic_load(&generation) ||
      frontmostPidProvider() != pid || !sameFocusedRange(pid, source, range))
    return nil;
  copySender(pid);
  // Electron and terminal text controls apply the copy command asynchronously.
  NSInteger after = before;
  for (unsigned attempt = 0; attempt < 4 && after == before; attempt++) {
    usleep(50000);
    after = pasteboard.changeCount;
  }
  BOOL sameApplication = frontmostPidProvider() == pid &&
                         ticket == atomic_load(&generation) && sameFocusedRange(pid, source, range);
  NSString *text = sameApplication && after != before
                       ? pasteboardText(pasteboard)
                       : nil;
  if (oversizedText(text) && oversized)
    *oversized = YES;
  // Do not overwrite a clipboard change made by the user while the copy was
  // in flight. The copied value is still usable for this one translation.
  if (after != before && pasteboard.changeCount == after)
    restorePasteboard(pasteboard, saved);
  return hasText(text) && !oversizedText(text) ? text : nil;
}

static void cancelSelectionRead(void) {
  atomic_fetch_add(&generation, 1);
  mousePress = nil;
  shiftPress = nil;
  navigationKey = 0;
  trackingRangeSelection = NO;
  if (pendingRead) {
    dispatch_block_cancel(pendingRead);
    pendingRead = nil;
  }
}

static void dismissWithAction(int action) {
  cancelSelectionRead();
  handedOff = NO;
  panelPinned = NO;
  pinnedPositionValid = NO;
  dragged = NO;
  callback(action, NULL);
}

static void dismiss(void) {
  dismissWithAction(Dismiss);
}

static void dismissTransient(void) {
  if (!panelPinned) {
    dismiss();
    return;
  }
  cancelSelectionRead();
  callback(DismissPending, NULL);
}

static void setSelectionAnchor(NSPoint location) {
  if (panelPinned)
    pendingAnchor = location;
  else
    anchor = location;
}

void mftp_selection_set_pinned(bool pinned) {
  if (panelPinned == pinned)
    return;
  panelPinned = pinned;
  pinnedPositionValid = pinned && expandedPanel && resultPanel.visible;
  if (pinnedPositionValid) {
    NSRect frame = resultPanel.frame;
    pinnedPosition = NSMakePoint(NSMinX(frame), NSMaxY(frame));
  }
  externalMouseDown = NO;
  cancelSelectionRead();
}

void mftp_selection_discard(void) { dismiss(); }

void mftp_selection_handoff(void) {
  // Keep the selected text available while the main translation page opens.
  mftp_selection_set_pinned(false);
  handedOff = YES;
}

static NSPoint screenPoint(CGPoint point) {
  return NSMakePoint(point.x, NSMaxY(NSScreen.screens.firstObject.frame) - point.y);
}

static void scheduleRead(pid_t pid, NSString *bundleId, NSURL *bundleURL, SelectionInput input,
                         MFTPSelectionPress *before, NSPoint location, unsigned long ticket,
                         SelectionAXMode knownMode, unsigned attempt) {
  // Chromium browsers can debounce accessibility updates. Electron apps get a
  // short retry window before falling back to the range-verified copy path.
  static const unsigned delaysMs[] = {50, 200, 550, 1500};
  trackingRangeSelection = input.kind == SelectByKeyExtension || input.kind == SelectByShortDrag;
  pendingRead = dispatch_block_create(0, ^{
    if (ticket != atomic_load(&generation) || frontmostPidProvider() != pid)
      return;
    SelectionAXMode mode =
        knownMode != SelectionAXDefault ? knownMode : detectBundleAXMode(bundleId, bundleURL);
    unsigned attempts = mode == SelectionAXChromium ? (unsigned)(sizeof(delaysMs) / sizeof(*delaysMs))
                        : mode == SelectionAXElectron ? 3 : 1;
    if (mode != SelectionAXDefault)
      prepareAXApp(pid, mode);
    MFTPSelectionPress *matching = (before && before.pid == pid) ? before : nil;
    ReadStatus status;
    id copySource;
    MFTPSelectionSample *observed = nil;
    NSString *text = readSelection(pid, input, matching, &status, &copySource, &observed);
    BOOL keyboard = keyboardInput(input.kind);
    BOOL oversized = status == ReadOversized;
    CGRect bounds = CGRectNull;
    if (observed && (text.length || oversized))
      bounds = selectionBounds((__bridge AXUIElementRef)observed.element);
    BOOL retry = (status == ReadUnknown || status == ReadEmpty || status == ReadCopyable) &&
                 attempt + 1 < attempts;
    if (status == ReadCopyable && !retry)
      text = copySelection(pid, copySource, &oversized, ticket);
    if (selectionDebugEnabled()) {
      fprintf(stderr,
              "[mftp-selection] pid=%d bundle=%s mode=%d attempt=%u/%u hasPress=%d status=%d "
              "textLen=%lu oversized=%d\n",
              (int)pid, bundleId.UTF8String ?: "-", (int)mode, attempt + 1, attempts,
              matching ? 1 : 0, (int)status, (unsigned long)text.length, oversized ? 1 : 0);
    }
    dispatch_async(dispatch_get_main_queue(), ^{
      if (ticket != atomic_load(&generation) || paused ||
          !mftp_selection_enabled() || !AXIsProcessTrusted() ||
          pid != frontmostPidProvider())
        return;
      pendingRead = nil;
      if (!retry && !text.length)
        trackingRangeSelection = NO;
      if (!retry && observed && shiftPress == before) {
        // A later chord must compare against the last accepted range, including a collapse.
        shiftPress.samples = @[observed];
        shiftPress.sampledAt = input.releasedAt;
      }
      NSPoint position = CGRectIsNull(bounds) ? location :
          screenPoint(CGPointMake(CGRectGetMinX(bounds), CGRectGetMaxY(bounds)));
      if (text.length) {
        setSelectionAnchor(position);
        callback(keyboard ? KeyboardSelected : Selected, text.UTF8String);
      } else if (retry) {
        scheduleRead(pid, bundleId, bundleURL, input, before, location, ticket, mode, attempt + 1);
      } else if (oversized) {
        setSelectionAnchor(position);
        callback(keyboard ? KeyboardOversized : Oversized, NULL);
      }
    });
  });
  dispatch_after(
      dispatch_time(DISPATCH_TIME_NOW, delaysMs[attempt] * NSEC_PER_MSEC),
      reader, pendingRead);
}

static SelectionInputKind selectionGesture(CGPoint point, NSInteger clicks, BOOL extending) {
  BOOL paired = externalMouseDown;
  externalMouseDown = NO;
  if (!paired)
    return SelectNoGesture;
  if (extending)
    return SelectByExtension;
  if (hypot(point.x - mouseOrigin.x, point.y - mouseOrigin.y) >= 3)
    return SelectByDrag;
  if (clicks >= 2)
    return SelectByClicks;
  return CGPointEqualToPoint(point, mouseOrigin) ? SelectNoGesture : SelectByShortDrag;
}

static BOOL belongsToPanel(NSWindow *window, NSWindow *panel) {
  return panel && (window == panel || window.parentWindow == panel);
}

static BOOL panelContains(NSWindow *panel, NSPoint point) {
  return panel.visible && !panel.ignoresMouseEvents && NSPointInRect(point, panel.frame);
}

static void beginMouseSelection(CGPoint point, NSInteger clicks) {
  // A double click may select the word on its second mouse-down. Reuse the
  // baseline from the first click in AppKit's uninterrupted click sequence.
  MFTPSelectionPress *firstPress = clicks > 1 ? mousePress : nil;
  mouseOrigin = point;
  dismissTransient();
  if (!enabled || paused || !AXIsProcessTrusted())
    return;
  if (firstPress) {
    mousePress = firstPress;
    return;
  }
  MFTPSelectionPress *press = [MFTPSelectionPress new];
  mousePress = press;
  pid_t selfPid = NSProcessInfo.processInfo.processIdentifier;
  unsigned long ticket = atomic_load(&generation);
  dispatch_async(reader, ^{
    if (ticket != atomic_load(&generation))
      return;
    pid_t pid = targetPidProvider(point);
    if (pid <= 0 || pid == selfPid)
      return;
    press.pid = pid;
    snapshotMousePress(pid, point, press);
  });
}

static void mouseEvent(NSEvent *event, BOOL local) {
  if (local) {
    // An AppKit drag can deliver its release through the global monitor.
    externalMouseDown = NO;
    mousePress = nil;
    NSWindow *window = event.window;
    if (!window || window.level >= NSPopUpMenuWindowLevel ||
        belongsToPanel(window, pendingPanel))
      return;
    if (event.type == NSEventTypeLeftMouseDown && !handedOff &&
        (panelPinned || !belongsToPanel(window, resultPanel)))
      dismissTransient();
    return;
  }

  // AppKit can deliver a batched pair after the live pointer has moved.
  CGEventRef cg = event.CGEvent;
  if (!cg)
    return;
  CGPoint point = CGEventGetLocation(cg);
  NSPoint location = screenPoint(point);
  if (event.type == NSEventTypeLeftMouseDown) {
    externalMouseDown = !panelContains(resultPanel, location) &&
                        !panelContains(pendingPanel, location);
    if (externalMouseDown)
      beginMouseSelection(point, event.clickCount);
    else
      mousePress = nil;
    return;
  }
  MFTPSelectionPress *press = mousePress;
  unsigned long ticket = atomic_load(&generation);
  BOOL extending = (event.modifierFlags & NSEventModifierFlagShift) != 0;
  if (press) {
    // Retain at most one baseline between clicks. A pending read owns its own
    // reference, even when a Chromium retry outlasts the double-click interval.
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(NSEvent.doubleClickInterval * NSEC_PER_SEC)),
                   dispatch_get_main_queue(), ^{
      if (ticket == atomic_load(&generation))
        mousePress = nil;
    });
  }
  SelectionInputKind kind = selectionGesture(point, event.clickCount, extending);
  if (kind == SelectNoGesture || paused || !AXIsProcessTrusted())
    return;
  NSRunningApplication *app = NSWorkspace.sharedWorkspace.frontmostApplication;
  pid_t pid = app.processIdentifier;
  if (pid <= 0 || pid == NSProcessInfo.processInfo.processIdentifier)
    return;
  SelectionInput input = {kind, mouseOrigin, point, event.timestamp};
  scheduleRead(pid, app.bundleIdentifier, app.bundleURL, input, press, location, ticket,
               SelectionAXDefault, 0);
}

static BOOL isNavigationKey(unsigned short key) {
  switch (key) {
  case kVK_LeftArrow: case kVK_RightArrow: case kVK_UpArrow: case kVK_DownArrow:
  case kVK_Home: case kVK_End: case kVK_PageUp: case kVK_PageDown:
    return YES;
  default:
    return NO;
  }
}

static void beginShiftPress(pid_t pid) {
  shiftPress = [MFTPSelectionPress new];
  shiftPress.pid = pid;
  __weak MFTPSelectionPress *pending = shiftPress;
  dispatch_async(reader, ^{
    MFTPSelectionPress *press = pending;
    if (!press || frontmostPidProvider() != pid)
      return;
    AXUIElementRef app = AXUIElementCreateApplication(pid);
    if (!app)
      return;
    AXUIElementSetMessagingTimeout(app, 0.15);
    id focused = attribute(app, kAXFocusedUIElementAttribute);
    CFRelease(app);
    if (!focused)
      return;
    AXUIElementRef element = (__bridge AXUIElementRef)focused;
    AXUIElementSetMessagingTimeout(element, 0.15);
    if (secure(element) || !keyboardTextElement(element))
      return;
    press.samples = @[sampleElementSelection(element, nil, YES)];
    press.sampledAt = NSProcessInfo.processInfo.systemUptime;
  });
}

static void handleSelectionKey(NSEvent *event, pid_t pid, NSString *bundleId,
                               NSURL *bundleURL, NSPoint location) {
  NSEventModifierFlags flags = event.modifierFlags;
  BOOL shift = (flags & NSEventModifierFlagShift) != 0;
  unsigned short key = event.keyCode;
  if (event.type == NSEventTypeFlagsChanged && shift) {
    if (!shiftPress && !externalMouseDown && (key == kVK_Shift || key == kVK_RightShift))
      beginShiftPress(pid);
    return;
  }
  if (event.type == NSEventTypeKeyDown) {
    if (shift && !(flags & NSEventModifierFlagControl) && isNavigationKey(key)) {
      if (event.isARepeat || externalMouseDown)
        return;
      MFTPSelectionPress *press = shiftPress;
      dismissTransient();
      if (press.pid == pid) {
        shiftPress = press;
        navigationKey = key;
      }
      return;
    }
    NSEventModifierFlags chord = flags & (NSEventModifierFlagCommand | NSEventModifierFlagControl |
                                          NSEventModifierFlagOption | NSEventModifierFlagShift);
    if (chord == NSEventModifierFlagCommand &&
        [event.charactersIgnoringModifiers.lowercaseString isEqualToString:@"a"]) {
      if (event.isARepeat)
        return;
      externalMouseDown = NO;
      dismissTransient();
      scheduleRead(pid, bundleId, bundleURL, (SelectionInput){.kind = SelectByKeyboard},
                   nil, location, atomic_load(&generation), SelectionAXDefault, 0);
    } else if (trackingRangeSelection && !(flags & NSEventModifierFlagControl) &&
               (!(flags & NSEventModifierFlagCommand) || isNavigationKey(key))) {
      dismissTransient();
    } else if (navigationKey || (trackingRangeSelection && pendingRead &&
                                !(flags & NSEventModifierFlagCommand))) {
      cancelSelectionRead();
    } else {
      shiftPress = nil;
    }
    return;
  }
  // Command shortcuts may not deliver a key-up. Either release completes the chord once.
  if (navigationKey && (event.type == NSEventTypeFlagsChanged || key == navigationKey)) {
    navigationKey = 0;
    if (shiftPress.pid == pid) {
      SelectionInput input = {.kind = SelectByKeyExtension, .releasedAt = event.timestamp};
      scheduleRead(pid, bundleId, bundleURL, input, shiftPress, location,
                   atomic_load(&generation), SelectionAXDefault, 0);
    }
  }
  if (!shift)
    shiftPress = nil;
}

static void keyboardEvent(NSEvent *event) {
  if (!enabled || paused)
    return;
  if (event.type == NSEventTypeKeyUp && !navigationKey)
    return;
  if (!shiftPress && !trackingRangeSelection) {
    BOOL startingShift = event.type == NSEventTypeFlagsChanged &&
                         (event.keyCode == kVK_Shift || event.keyCode == kVK_RightShift) &&
                         (event.modifierFlags & NSEventModifierFlagShift);
    BOOL command = event.type == NSEventTypeKeyDown &&
                   (event.modifierFlags & NSEventModifierFlagCommand);
    if (!startingShift && !command)
      return;
  }
  NSRunningApplication *app = NSWorkspace.sharedWorkspace.frontmostApplication;
  pid_t pid = app.processIdentifier;
  if (pid <= 0 || pid == NSProcessInfo.processInfo.processIdentifier || !AXIsProcessTrusted())
    return;
  handleSelectionKey(event, pid, app.bundleIdentifier, app.bundleURL, NSEvent.mouseLocation);
}

@interface MFTPTranslationServices : NSObject
@end
static MFTPTranslationServices *provider;
static bool refresh(BOOL force);

@implementation MFTPTranslationServices
- (void)translateSelection:(NSPasteboard *)pasteboard
                  userData:(NSString *)data
                     error:(NSString **)error {
  NSString *text = pasteboardText(pasteboard);
  if (!text.length)
    return;
  dismissTransient();
  setSelectionAnchor(NSEvent.mouseLocation);
  if (oversizedText(text))
    callback(Oversized, NULL);
  else
    callback(Service, text.UTF8String);
}
- (void)showMain:(id)sender {
  callback(OpenMain, NULL);
}
- (void)togglePause:(id)sender {
  paused = !paused;
  dismiss();
  refresh(YES);
  callback(StatusChanged, NULL);
}
- (void)quit:(id)sender {
  callback(Quit, NULL);
}
@end

static void addMenuAction(NSMenu *menu, NSString *title, SEL action,
                          NSString *key, NSString *symbol,
                          NSImageName fallback) {
  NSMenuItem *item = [menu addItemWithTitle:title
                                     action:action
                              keyEquivalent:key];
  NSImage *image = nil;
  if (@available(macOS 11.0, *))
    image = [NSImage imageWithSystemSymbolName:symbol
                      accessibilityDescription:nil];
  image = [image ?: [NSImage imageNamed:fallback] copy];
  image.template = YES;
  image.size = NSMakeSize(16, 16);
  item.image = image;
  item.target = provider;
}

static void syncGlobalMonitor(BOOL active) {
  if (active && !globalMonitor) {
    globalMonitor =
        [NSEvent addGlobalMonitorForEventsMatchingMask:NSEventMaskLeftMouseUp |
                                                       NSEventMaskLeftMouseDown
                                               handler:^(NSEvent *e) {
                                                 mouseEvent(e, NO);
                                               }];
  } else if (!active && globalMonitor) {
    [NSEvent removeMonitor:globalMonitor];
    globalMonitor = nil;
    externalMouseDown = NO;
    dismiss();
  }
  if (active && !globalKeyMonitor) {
    globalKeyMonitor = [NSEvent
        addGlobalMonitorForEventsMatchingMask:NSEventMaskKeyDown | NSEventMaskKeyUp |
                                               NSEventMaskFlagsChanged
                                      handler:^(NSEvent *e) { keyboardEvent(e); }];
  } else if (!active && globalKeyMonitor) {
    [NSEvent removeMonitor:globalKeyMonitor];
    globalKeyMonitor = nil;
  }
}

static void refreshControls(void) {
  if (enabled && !paused) {
    NSEventMask mask = NSEventMaskLeftMouseUp | NSEventMaskLeftMouseDown;
    if (!localMonitor)
      localMonitor =
          [NSEvent addLocalMonitorForEventsMatchingMask:mask
                                                handler:^NSEvent *(NSEvent *e) {
                                                  mouseEvent(e, YES);
                                                  return e;
                                                }];
  } else {
    if (localMonitor)
      [NSEvent removeMonitor:localMonitor];
    localMonitor = nil;
  }
  if (!enabled) {
    if (statusItem)
      [NSStatusBar.systemStatusBar removeStatusItem:statusItem];
    statusItem = nil;
    return;
  }
  if (!statusItem) {
    statusItem = [NSStatusBar.systemStatusBar
        statusItemWithLength:NSSquareStatusItemLength];
    statusItem.button.image = menuBarIcon;
    statusItem.button.toolTip = @"MFTP";
    statusItem.button.accessibilityLabel = @"MFTP";
  }
  if (menuLabels.count != 4)
    return;
  NSMenu *menu = [NSMenu new];
  addMenuAction(menu, menuLabels[0], @selector(showMain:), @"", @"macwindow",
                NSImageNameTouchBarOpenInBrowserTemplate);
  [menu addItem:NSMenuItem.separatorItem];
  addMenuAction(menu, menuLabels[paused ? 2 : 1], @selector(togglePause:), @"",
                paused ? @"play.circle" : @"pause.circle",
                paused ? NSImageNameTouchBarPlayTemplate
                       : NSImageNameTouchBarPauseTemplate);
  [menu addItem:NSMenuItem.separatorItem];
  addMenuAction(menu, menuLabels[3], @selector(quit:), @"q", @"xmark",
                NSImageNameStopProgressTemplate);
  statusItem.menu = menu;
}

// Defaults store the user's choice across a grant or relaunch. Publish an
// enabled state only once this process can actually observe external selections.
static BOOL syncEnabled(BOOL requested, BOOL trusted) {
  syncGlobalMonitor(requested && trusted && !paused);
  BOOL next = requested && trusted && (paused || globalMonitor != nil);
  BOOL changed = enabled != next;
  enabled = next;
  return changed;
}

static void selectionDidActivate(pid_t pid) {
  if (handedOff && pid == NSProcessInfo.processInfo.processIdentifier)
    return;
  // Clicking directly into an unfocused external window delivers activation while
  // the drag is already in progress. Dismiss visible panels without wiping the
  // active mouse-down baseline.
  if (externalMouseDown && pid != NSProcessInfo.processInfo.processIdentifier) {
    handedOff = NO;
    if (panelPinned) {
      callback(DismissPending, NULL);
    } else {
      panelPinned = NO;
      pinnedPositionValid = NO;
      dragged = NO;
      callback(Dismiss, NULL);
    }
    return;
  }
  dismissTransient();
}

static bool refresh(BOOL force) {
  BOOL trusted = AXIsProcessTrusted();
  BOOL changed = syncEnabled(
      [NSUserDefaults.standardUserDefaults boolForKey:enableKey], trusted);
  if (changed && !enabled)
    dismissWithAction(DismissImmediately);
  if (force || changed) {
    refreshControls();
    updateBrowser();
  }
  if (changed)
    callback(StatusChanged, NULL);
  return trusted;
}

bool mftp_selection_trusted(void) { return refresh(NO); }

void mftp_selection_install(SelectionCallback handler, const uint8_t *iconPNG,
                            size_t iconLength) {
  callback = handler;
  menuBarIcon = [[NSImage alloc]
      initWithData:[NSData dataWithBytes:iconPNG length:iconLength]];
  // Keep the artwork's square canvas (21pt) with its wider top and bottom
  // padding instead of squeezing it into a square: drive the height only and
  // let the width follow the intrinsic aspect ratio.
  NSSize natural = menuBarIcon.size;
  const CGFloat menuBarIconHeight = 21;
  menuBarIcon.size =
      natural.height > 0
          ? NSMakeSize(menuBarIconHeight * natural.width / natural.height,
                       menuBarIconHeight)
          : NSMakeSize(menuBarIconHeight, menuBarIconHeight);
  // The status bar icon is a monochrome alpha mask, so let AppKit tint it for
  // the current menu bar appearance instead of drawing its raw black pixels.
  menuBarIcon.template = YES;
  reader = dispatch_queue_create("com.imehc.mftp.translation-selection",
                                 DISPATCH_QUEUE_SERIAL);
  if ([NSUserDefaults.standardUserDefaults objectForKey:fixedXKey] &&
      [NSUserDefaults.standardUserDefaults objectForKey:fixedYKey]) {
    fixedPosition = NSMakePoint(
        [NSUserDefaults.standardUserDefaults doubleForKey:fixedXKey],
        [NSUserDefaults.standardUserDefaults doubleForKey:fixedYKey]);
    fixedPositionValid = YES;
  }
  provider = [MFTPTranslationServices new];
  NSApp.servicesProvider = provider;
  activationObserver = [NSWorkspace.sharedWorkspace.notificationCenter
      addObserverForName:NSWorkspaceDidActivateApplicationNotification
                  object:nil
                   queue:NSOperationQueue.mainQueue
              usingBlock:^(NSNotification *note) {
                NSRunningApplication *app = note.userInfo[NSWorkspaceApplicationKey];
                selectionDidActivate(app.processIdentifier);
                mftp_selection_trusted();
                updateBrowser();
              }];
  refresh(YES);
}

void mftp_selection_labels(const char *open, const char *pause,
                           const char *resume, const char *quit) {
  menuLabels = @[ @(open), @(pause), @(resume), @(quit) ];
  refresh(YES);
}

void mftp_selection_enable(bool enabled, bool prompt) {
  [NSUserDefaults.standardUserDefaults setBool:enabled forKey:enableKey];
  paused = NO;
  dismissWithAction(DismissImmediately);
  if (enabled && prompt && !AXIsProcessTrusted())
    AXIsProcessTrustedWithOptions(
        (__bridge CFDictionaryRef)
            @{(__bridge NSString *)kAXTrustedCheckOptionPrompt : @YES});
  refresh(YES);
}

void mftp_selection_anchor(void) { setSelectionAnchor(NSEvent.mouseLocation); }

static NSScreen *screenForPoint(NSPoint point) {
  for (NSScreen *screen in NSScreen.screens)
    if (NSPointInRect(point, screen.frame))
      return screen;
  return NSScreen.mainScreen;
}

static NSPoint panelAnchor(BOOL expanded, BOOL *positioned) {
  *positioned = expanded && (dragged || pinnedPositionValid ||
                              (fixedPositionMode && fixedPositionValid));
  if (!*positioned)
    return anchor;
  if (dragged)
    return dragPosition;
  return pinnedPositionValid ? pinnedPosition : fixedPosition;
}

static NSRect panelFrame(NSPoint point, BOOL positioned, BOOL expanded,
                         unsigned height) {
  NSRect area = NSInsetRect(screenForPoint(point).visibleFrame, 6, 6);
  if (NSIsEmptyRect(area))
    return NSZeroRect;
  CGFloat width = MIN(expanded ? 360 : 46, NSWidth(area));
  CGFloat panelSize = MIN(expanded ? MAX(72, MIN(height, 360)) : 46,
                          NSHeight(area));
  // A fixed point is the top-left corner, independent of content height.
  CGFloat x = positioned ? point.x : point.x + 8;
  CGFloat y = point.y - panelSize - (positioned ? 0 : 8);
  if (!positioned && x + width > NSMaxX(area))
    x = point.x - width - 8;
  if (!positioned && y < NSMinY(area))
    y = point.y + 8;
  return NSMakeRect(MAX(NSMinX(area), MIN(x, NSMaxX(area) - width)),
                    MAX(NSMinY(area), MIN(y, NSMaxY(area) - panelSize)),
                    width, panelSize);
}

static BOOL layoutPanel(NSWindow *panel, BOOL expanded, unsigned height) {
  BOOL positioned;
  NSPoint point = panelAnchor(expanded, &positioned);
  NSRect frame = panelFrame(point, positioned, expanded, height);
  if (NSIsEmptyRect(frame))
    return NO;
  positionedOrigin = frame.origin;
  [panel setHasShadow:expanded];
  [panel setFrame:frame display:YES];
  return YES;
}

static BOOL layoutPending(void) {
  NSRect frame = panelFrame(pendingAnchor, NO, NO, 0);
  if (NSIsEmptyRect(frame))
    return NO;
  [pendingPanel setFrame:frame display:YES];
  return YES;
}

bool mftp_selection_present_pending(void *window) {
  NSWindow *panel = (__bridge NSWindow *)window;
  pendingPanel = panel;
  if (!layoutPending())
    return false;
  [panel orderFrontRegardless];
  return panel.visible;
}

static void trackPanel(NSWindow *panel) {
  resultPanel = panel;
  moveObserver = [NSNotificationCenter.defaultCenter
      addObserverForName:NSWindowDidMoveNotification object:panel
      queue:NSOperationQueue.mainQueue
      usingBlock:^(NSNotification *note) {
        NSWindow *moved = note.object;
        NSRect frame = moved.frame;
        if (!moved.visible || !expandedPanel || measuringPanel ||
            NSEqualPoints(frame.origin, positionedOrigin))
          return;
        dragged = YES;
        dragPosition = NSMakePoint(NSMinX(frame), NSMaxY(frame));
        fixedPosition = dragPosition;
        fixedPositionValid = YES;
        NSPoint position = fixedPosition;
        unsigned revision = ++moveRevision;
        // Coalesce moves while AppKit tracks the mouse.
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 180 * NSEC_PER_MSEC),
                       dispatch_get_main_queue(), ^{
          if (revision != moveRevision)
            return;
          [NSUserDefaults.standardUserDefaults setDouble:position.x forKey:fixedXKey];
          [NSUserDefaults.standardUserDefaults setDouble:position.y forKey:fixedYKey];
        });
      }];
  screenObserver = [NSNotificationCenter.defaultCenter
      addObserverForName:NSApplicationDidChangeScreenParametersNotification
      object:nil queue:NSOperationQueue.mainQueue
      usingBlock:^(NSNotification *__unused note) {
        NSWindow *current = resultPanel;
        if (current.visible)
          layoutPanel(current, expandedPanel, panelHeight);
        if (pendingPanel.visible)
          layoutPending();
      }];
}

bool mftp_selection_position(void *window, bool expanded, unsigned height) {
  NSWindow *panel = (__bridge NSWindow *)window;
  if (!resultPanel)
    trackPanel(panel);
  if (expanded && !panelPinned)
    trackingRangeSelection = NO;
  expandedPanel = expanded;
  panelHeight = height;
  measuringPanel = expanded && height == 0;
  if (measuringPanel)
    [panel orderOut:nil];
  if (!layoutPanel(panel, expanded, height))
    return false;
  if (!measuringPanel)
    [panel orderFrontRegardless];
  return measuringPanel || panel.visible;
}

void mftp_selection_set_position_mode(bool fixed) {
  if (fixed == fixedPositionMode)
    return;
  fixedPositionMode = fixed;
  NSWindow *panel = resultPanel;
  if (fixed && !fixedPositionValid) {
    NSRect area = screenForPoint(anchor).visibleFrame;
    fixedPosition = panel.visible && expandedPanel
        ? NSMakePoint(NSMinX(panel.frame), NSMaxY(panel.frame))
        : NSMakePoint(NSMinX(area) + 24, NSMaxY(area) - 24);
    fixedPositionValid = !NSIsEmptyRect(area);
  }
  // Keep a manual drag until this selection is dismissed.
  if (!dragged && !panelPinned && panel.visible && expandedPanel)
    layoutPanel(panel, YES, panelHeight);
}

void mftp_selection_stop(void) {
  dismissWithAction(DismissImmediately);
  if (globalMonitor)
    [NSEvent removeMonitor:globalMonitor];
  if (localMonitor)
    [NSEvent removeMonitor:localMonitor];
  if (globalKeyMonitor)
    [NSEvent removeMonitor:globalKeyMonitor];
  globalMonitor = nil;
  globalKeyMonitor = nil;
  localMonitor = nil;
  if (activationObserver)
    [NSWorkspace.sharedWorkspace.notificationCenter
        removeObserver:activationObserver];
  activationObserver = nil;
  if (moveObserver)
    [NSNotificationCenter.defaultCenter removeObserver:moveObserver];
  if (screenObserver)
    [NSNotificationCenter.defaultCenter removeObserver:screenObserver];
  moveObserver = nil;
  screenObserver = nil;
  if (statusItem)
    [NSStatusBar.systemStatusBar removeStatusItem:statusItem];
  statusItem = nil;
  NSApp.servicesProvider = nil;
  dispatch_sync(reader, ^{
    prepareAXApp(0, SelectionAXDefault);
  });
}
