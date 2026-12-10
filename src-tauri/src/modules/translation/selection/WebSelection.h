#pragma once

#import "WebSelectionHit.h"

typedef enum {
  SelectNoGesture, SelectByKeyboard, SelectByDrag, SelectByClicks, SelectByExtension
} SelectionInputKind;
typedef struct {
  SelectionInputKind kind;
  CGPoint origin, end;
  NSTimeInterval releasedAt;
} SelectionInput;

typedef struct {
  BOOL known;
  CFRange offsets;
  NSTimeInterval sampledAt;
} WebRange;

// The main thread owns the click sequence. Only the serial AX reader accesses
// its document and range samples. No selected text is retained on mouse-down.
@interface MFTPWebPress : NSObject
@property(nonatomic) pid_t pid;
@property(nonatomic, strong) id document;
@property(nonatomic) WebRange plain, marker;
@end
@implementation MFTPWebPress
@end

static WebRange webRange(AXUIElementRef doc, BOOL marker, id *selected) {
  CFStringRef key = marker ? CFSTR("AXSelectedTextMarkerRange") : kAXSelectedTextRangeAttribute;
  CFTypeRef raw = NULL;
  AXError error = AXUIElementCopyAttributeValue(doc, key, &raw);
  id value = CFBridgingRelease(raw);
  if (selected)
    *selected = value;
  if (error == kAXErrorNoValue)
    return (WebRange){YES, CFRangeMake(kCFNotFound, 0), NSProcessInfo.processInfo.systemUptime};
  CFRange offsets;
  if (error == kAXErrorSuccess && webSelectionOffsets(doc, value, marker, &offsets))
    return (WebRange){YES, offsets, NSProcessInfo.processInfo.systemUptime};
  return (WebRange){0};
}

static BOOL sameWebRange(WebRange a, WebRange b) {
  return a.known && b.known && a.offsets.location == b.offsets.location &&
         a.offsets.length == b.offsets.length;
}

static void snapshotWebPress(pid_t pid, CGPoint point, MFTPWebPress *press) {
  AXUIElementRef app = AXUIElementCreateApplication(pid);
  if (!app)
    return;
  AXUIElementSetMessagingTimeout(app, 0.15);
  AXUIElementRef hit = NULL;
  AXUIElementCopyElementAtPosition(app, point.x, point.y, &hit);
  id document = CFBridgingRelease(hit);
  if (hit)
    AXUIElementSetMessagingTimeout(hit, 0.15);
  if ([attribute(hit, kAXRoleAttribute) isEqual:@"AXWebArea"] && !secure(hit) &&
      !secure((__bridge AXUIElementRef)attribute(app, kAXFocusedUIElementAttribute))) {
    press.plain = webRange(hit, NO, NULL);
    press.marker = webRange(hit, YES, NULL);
    press.document = document;
  }
  CFRelease(app);
}

// A page can have the same screen coordinates as a different tab, child
// frame or overlay by the time its AX replies arrive. Check the release target.
static BOOL webReleaseInDocument(pid_t pid, AXUIElementRef doc, CGPoint point) {
  AXUIElementRef app = AXUIElementCreateApplication(pid);
  if (!app)
    return NO;
  AXUIElementSetMessagingTimeout(app, 0.15);
  id focused = attribute(app, kAXFocusedUIElementAttribute);
  AXUIElementRef hit = NULL;
  AXUIElementCopyElementAtPosition(app, point.x, point.y, &hit);
  CFRelease(app);
  id node = CFBridgingRelease(hit);
  if (secure((__bridge AXUIElementRef)focused))
    return NO;
  for (unsigned depth = 0; node && depth < 12; depth++) {
    AXUIElementRef element = (__bridge AXUIElementRef)node;
    AXUIElementSetMessagingTimeout(element, 0.15);
    if (secure(element))
      return NO;
    id role = attribute(element, kAXRoleAttribute);
    if ([role isEqual:@"AXWebArea"])
      return CFEqual(element, doc);
    if (!depth && !textRole(role) &&
        ![@[@"AXGroup", @"AXHeading", @"AXParagraph"] containsObject:role ?: @""])
      return NO;
    node = attribute(element, kAXParentAttribute);
  }
  return NO;
}

static BOOL webGestureMatches(AXUIElementRef doc, SelectionInput input, BOOL marker,
                              WebRange before, WebRange after) {
  // AppKit can deliver events in a batch. A late AX sample cannot establish
  // what this representation contained before the physical release.
  if (!before.known || !(before.sampledAt <= input.releasedAt) || sameWebRange(before, after))
    return NO;
  CFRange range = after.offsets;
  WebHit end = webSelectionHit(doc, range, marker, input.end);
  if (!end)
    return NO;
  if (input.kind == SelectByExtension) {
    // Shift moves one end, including when the selection crosses its anchor.
    if (before.offsets.location < 0)
      return NO;
    CFIndex oldStart = before.offsets.location, oldEnd = oldStart + before.offsets.length;
    CFIndex start = range.location, limit = start + range.length;
    return ((end & WebHitEnd) && (start == oldStart || start == oldEnd)) ||
           ((end & WebHitStart) && (limit == oldStart || limit == oldEnd));
  }
  WebHit start = CGPointEqualToPoint(input.origin, input.end)
                     ? end : webSelectionHit(doc, range, marker, input.origin);
  if (input.kind == SelectByClicks)
    return (start & WebHitInside) && (end & WebHitInside);
  return ((start & WebHitStart) && (end & WebHitEnd)) ||
         ((start & WebHitEnd) && (end & WebHitStart));
}

static id webTextPrefix(AXUIElementRef doc, CFRange offsets, BOOL marker) {
  CFRange prefix = CFRangeMake(offsets.location, (CFIndex)selectionLimit);
  if (!marker)
    return CFBridgingRelease(AXValueCreate(kAXValueCFRangeType, &prefix));
  id first = parameterized(doc, CFSTR("AXTextMarkerForIndex"), @(prefix.location));
  id last = parameterized(doc, CFSTR("AXTextMarkerForIndex"), @(prefix.location + prefix.length));
  if (webMarkerIndex(doc, first) != prefix.location ||
      webMarkerIndex(doc, last) != prefix.location + prefix.length)
    return nil;
  return CFBridgingRelease(AXTextMarkerRangeCreate(kCFAllocatorDefault,
      (__bridge AXTextMarkerRef)first, (__bridge AXTextMarkerRef)last));
}

static NSString *webRangeText(AXUIElementRef doc, WebRange range, id selected,
                              BOOL marker, ReadStatus *status) {
  BOOL overLimit = (NSUInteger)range.offsets.length > selectionLimit;
  id requested = overLimit ? webTextPrefix(doc, range.offsets, marker) : selected;
  id text = parameterized(doc, marker ? CFSTR("AXStringForTextMarkerRange")
                                      : kAXStringForRangeParameterizedAttribute, requested);
  if (!hasText(text) || !sameWebRange(range, webRange(doc, marker, NULL)))
    return nil;
  *status = overLimit || oversizedText(text) ? ReadOversized : ReadText;
  return *status == ReadText ? text : nil;
}

static NSString *readWebSelection(AXUIElementRef doc, SelectionInput input,
                                  MFTPWebPress *press, ReadStatus *status) {
  *status = ReadEmpty;
  if (!press.document || !CFEqual((__bridge CFTypeRef)press.document, doc) || secure(doc))
    return nil;
  // WebKit can expose a collapsed ordinary range alongside a real marker
  // selection. If local marker geometry is unavailable, use ordinary ranges
  // only when the two descriptions agree on the current selection.
  id selected;
  WebRange marker = webRange(doc, YES, &selected);
  if (marker.known && marker.offsets.length) {
    if (press.marker.sampledAt <= input.releasedAt && sameWebRange(press.marker, marker))
      return nil;
    if (webGestureMatches(doc, input, YES, press.marker, marker))
      return webRangeText(doc, marker, selected, YES, status);
  }
  WebRange plain = webRange(doc, NO, &selected);
  if (!plain.known || !plain.offsets.length ||
      (marker.offsets.length && !sameWebRange(marker, plain)) ||
      !webGestureMatches(doc, input, NO, press.plain, plain))
    return nil;
  return webRangeText(doc, plain, selected, NO, status);
}
