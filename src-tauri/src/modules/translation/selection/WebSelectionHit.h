#pragma once

typedef NS_OPTIONS(NSUInteger, WebHit) {
  WebHitInside = 1,
  WebHitStart = 2,
  WebHitEnd = 4,
};

// Bound both the requested span and the response, even for a malformed provider.
static const CFIndex webMaxCharacterUnits = 128;

static BOOL webTypeIs(id value, CFTypeID type) {
  return value && CFGetTypeID((__bridge CFTypeRef)value) == type;
}

static CFIndex webMarkerIndex(AXUIElementRef doc, id marker) {
  if (!webTypeIs(marker, AXTextMarkerGetTypeID()))
    return kCFNotFound;
  id number = parameterized(doc, CFSTR("AXIndexForTextMarker"), marker);
  CFIndex index;
  if (!webTypeIs(number, CFNumberGetTypeID()) ||
      !CFNumberGetValue((__bridge CFNumberRef)number, kCFNumberCFIndexType, &index) ||
      index < 0 || index == NSNotFound)
    return kCFNotFound;
  return index;
}

static BOOL webSelectionOffsets(AXUIElementRef doc, id value, BOOL marker,
                                CFRange *bounds) {
  if (!marker)
    return selectedRange(value, bounds) && bounds->location != NSNotFound;
  if (!doc || !webTypeIs(value, AXTextMarkerRangeGetTypeID()))
    return NO;
  AXTextMarkerRangeRef range = (__bridge AXTextMarkerRangeRef)value;
  id first = CFBridgingRelease(AXTextMarkerRangeCopyStartMarker(range));
  id last = CFBridgingRelease(AXTextMarkerRangeCopyEndMarker(range));
  CFIndex a = webMarkerIndex(doc, first);
  CFIndex b = webMarkerIndex(doc, last);
  if (a == kCFNotFound || b == kCFNotFound)
    return NO;
  *bounds = CFRangeMake(MIN(a, b), MAX(a, b) - MIN(a, b));
  return YES;
}

static BOOL webIsVisibleCharacter(id text) {
  if (![text isKindOfClass:NSString.class])
    return NO;
  NSString *character = text;
  if (!character.length || character.length > (NSUInteger)webMaxCharacterUnits ||
      [character rangeOfString:@"\uFFFC"].location != NSNotFound ||
      !NSEqualRanges([character rangeOfComposedCharacterSequenceAtIndex:0],
                     NSMakeRange(0, character.length)))
    return NO;
  // A selected sentence can begin with punctuation or an emoji. A space,
  // attachment or standalone formatting character cannot establish a hit.
  static NSCharacterSet *visibleBases;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    NSMutableCharacterSet *bases = [NSCharacterSet.alphanumericCharacterSet mutableCopy];
    [bases formUnionWithCharacterSet:NSCharacterSet.punctuationCharacterSet];
    [bases formUnionWithCharacterSet:NSCharacterSet.symbolCharacterSet];
    [bases formIntersectionWithCharacterSet:NSCharacterSet.nonBaseCharacterSet.invertedSet];
    visibleBases = [bases copy];
  });
  return [character rangeOfCharacterFromSet:visibleBases].location != NSNotFound;
}

static CGRect webTextBounds(AXUIElementRef doc, id range, BOOL marker) {
  id value = parameterized(doc, marker ? CFSTR("AXBoundsForTextMarkerRange")
                                       : kAXBoundsForRangeParameterizedAttribute, range);
  CGRect rect;
  if (!webTypeIs(value, AXValueGetTypeID()) ||
      !AXValueGetValue((__bridge AXValueRef)value, kAXValueCGRectType, &rect) ||
      CGRectIsInfinite(rect) || !isfinite(rect.size.width) || !isfinite(rect.size.height) ||
      !isfinite(rect.origin.x) || !isfinite(rect.origin.y) ||
      !isfinite(CGRectGetMaxX(rect)) || !isfinite(CGRectGetMaxY(rect)) ||
      rect.size.width < 0 || rect.size.height < 0)
    return CGRectNull;
  return rect;
}

static CGRect webCharacterAtPoint(AXUIElementRef doc, id range, BOOL marker, CGPoint point) {
  CGRect rect = webTextBounds(doc, range, marker);
  // The far edge can coincide with the selection's end caret. Do not pad
  // these bounds: a position query may snap across the blank part of a line.
  if (CGRectIsEmpty(rect) || point.x < CGRectGetMinX(rect) || point.x > CGRectGetMaxX(rect) ||
      point.y < CGRectGetMinY(rect) || point.y > CGRectGetMaxY(rect))
    return CGRectNull;
  CFStringRef key = marker ? CFSTR("AXStringForTextMarkerRange") : kAXStringForRangeParameterizedAttribute;
  return webIsVisibleCharacter(parameterized(doc, key, range)) ? rect : CGRectNull;
}

static WebHit webCharacterFlags(CFRange selected, CFIndex start, CFIndex end) {
  CFIndex limit = selected.location + selected.length;
  if (start < 0 || end <= start || end - start > webMaxCharacterUnits)
    return 0;
  if (end == selected.location) return WebHitStart;
  if (start == limit) return WebHitEnd;
  if (start < selected.location || end > limit)
    return 0;
  WebHit flags = WebHitInside;
  if (start == selected.location) flags |= WebHitStart;
  if (end == limit) flags |= WebHitEnd;
  return flags;
}

// A character query reports the glyph under the pointer, not the insertion
// point. Only the half facing a verified visual boundary can round to it.
static BOOL webFacingHalf(CGFloat p, CGFloat lo, CGFloat hi, CGFloat otherLo, CGFloat otherHi) {
  BOOL atLow = fabs(lo - otherHi) <= 0.5, atHigh = fabs(hi - otherLo) <= 0.5;
  if (atLow == atHigh) return NO;
  CGFloat mid = lo + (hi - lo) / 2;
  return atLow ? p < mid : p > mid;
}

static BOOL webSharesSpan(CGFloat p, CGFloat a, CGFloat b, CGFloat c, CGFloat d) {
  CGFloat lo = MAX(a, c), hi = MIN(b, d);
  return lo < hi && lo <= p && p <= hi;
}

static BOOL webPlainBoundaryHit(AXUIElementRef doc, CFRange selected, WebHit side,
                                CGRect glyph, CGPoint point) {
  CFIndex edge = side == WebHitStart ? selected.location : selected.location + selected.length;
  CFRange insertion = CFRangeMake(edge, 0);
  id collapsed = CFBridgingRelease(AXValueCreate(kAXValueCFRangeType, &insertion));
  CGRect caret = webTextBounds(doc, collapsed, NO);
  if (!CGRectIsNull(caret)) {
    if (caret.size.width <= 2 && caret.size.width < caret.size.height)
      return webSharesSpan(point.y, CGRectGetMinY(glyph), CGRectGetMaxY(glyph),
                           CGRectGetMinY(caret), CGRectGetMaxY(caret)) &&
             webFacingHalf(point.x, CGRectGetMinX(glyph), CGRectGetMaxX(glyph),
                           CGRectGetMidX(caret), CGRectGetMidX(caret));
    if (caret.size.height <= 2 && caret.size.height < caret.size.width)
      return webSharesSpan(point.x, CGRectGetMinX(glyph), CGRectGetMaxX(glyph),
                           CGRectGetMinX(caret), CGRectGetMaxX(caret)) &&
             webFacingHalf(point.y, CGRectGetMinY(glyph), CGRectGetMaxY(glyph),
                           CGRectGetMidY(caret), CGRectGetMidY(caret));
  }
  // Some providers expose glyph boxes but no caret. Require the selected
  // neighbor to share a side on this line, in either visual reading direction.
  CFIndex index = side == WebHitStart ? edge : edge - 1;
  id neighbor = parameterized(doc, kAXRangeForIndexParameterizedAttribute, @(index));
  CFRange offsets;
  if (!selectedRange(neighbor, &offsets) ||
      (webCharacterFlags(selected, offsets.location, offsets.location + offsets.length) &
       (WebHitInside | side)) != (WebHitInside | side) ||
      !webIsVisibleCharacter(parameterized(doc, kAXStringForRangeParameterizedAttribute, neighbor)))
    return NO;
  CGRect box = webTextBounds(doc, neighbor, NO);
  return !CGRectIsEmpty(box) &&
         webSharesSpan(point.y, CGRectGetMinY(glyph), CGRectGetMaxY(glyph),
                       CGRectGetMinY(box), CGRectGetMaxY(box)) &&
         webFacingHalf(point.x, CGRectGetMinX(glyph), CGRectGetMaxX(glyph),
                       CGRectGetMinX(box), CGRectGetMaxX(box));
}

static WebHit webMarkerNeighborHit(AXUIElementRef doc, CFRange selected, CGPoint point,
                                   id caret, CFIndex index, BOOL previous) {
  id neighbor = parameterized(doc, previous ? CFSTR("AXPreviousTextMarkerForTextMarker")
                                            : CFSTR("AXNextTextMarkerForTextMarker"), caret);
  CFIndex other = webMarkerIndex(doc, neighbor);
  WebHit flags = previous ? webCharacterFlags(selected, other, index)
                          : webCharacterFlags(selected, index, other);
  if (!flags)
    return 0;
  AXTextMarkerRef left = (__bridge AXTextMarkerRef)(previous ? neighbor : caret);
  AXTextMarkerRef right = (__bridge AXTextMarkerRef)(previous ? caret : neighbor);
  id character = CFBridgingRelease(AXTextMarkerRangeCreate(kCFAllocatorDefault, left, right));
  return CGRectIsNull(webCharacterAtPoint(doc, character, YES, point)) ? 0 : flags;
}

static WebHit webSelectionHit(AXUIElementRef doc, CFRange selectionOffsets, BOOL marker,
                              CGPoint point) {
  if (!doc || selectionOffsets.location < 0 || selectionOffsets.length <= 0 ||
      selectionOffsets.location > LONG_MAX - selectionOffsets.length ||
      !isfinite(point.x) || !isfinite(point.y))
    return 0;
  id position = CFBridgingRelease(AXValueCreate(kAXValueCGPointType, &point));
  if (!marker) {
    id character = parameterized(doc, kAXRangeForPositionParameterizedAttribute, position);
    CFRange range;
    if (!selectedRange(character, &range))
      return 0;
    WebHit flags = webCharacterFlags(selectionOffsets, range.location, range.location + range.length);
    if (!flags) return 0;
    CGRect glyph = webCharacterAtPoint(doc, character, NO, point);
    if (CGRectIsNull(glyph)) return 0;
    if (flags & WebHitInside) return flags;
    return webPlainBoundaryHit(doc, selectionOffsets, flags, glyph, point) ? flags : 0;
  }
  // Web markers identify insertion points. Either neighboring character may
  // be under the cursor, including at bidi or wrapped line boundaries.
  id caret = parameterized(doc, CFSTR("AXTextMarkerForPosition"), position);
  CFIndex index = webMarkerIndex(doc, caret);
  if (index < selectionOffsets.location || index > selectionOffsets.location + selectionOffsets.length)
    return 0;
  WebHit left = webMarkerNeighborHit(doc, selectionOffsets, point, caret, index, YES);
  return left | webMarkerNeighborHit(doc, selectionOffsets, point, caret, index, NO);
}
