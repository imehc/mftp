package com.imehc.mftp

import android.app.Activity
import android.graphics.Rect
import android.os.Build
import android.view.View
import android.webkit.WebView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.ScriptHandler
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/** Publishes native geometry once; pages and portals share the same viewport. */
class WebViewInsets(
  private val activity: Activity,
  private val webView: WebView,
  private val onImeVisibilityChanged: (Boolean) -> Unit,
) {
  private var script: String? = null
  private var documentStartScript: ScriptHandler? = null
  private val reapply = Runnable { apply() }
  private val layoutListener = View.OnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
    refresh()
  }

  init {
    ViewCompat.setOnApplyWindowInsetsListener(webView) { _, insets ->
      update(insets)
      // Fallback for WebViews without DOCUMENT_START_SCRIPT or initial load racing insets.
      webView.removeCallbacks(reapply)
      webView.postDelayed(reapply, 500)
      webView.postDelayed(reapply, 2000)
      insets
    }
    webView.addOnLayoutChangeListener(layoutListener)
    ViewCompat.requestApplyInsets(webView)
  }

  fun refresh() {
    val rootInsets = ViewCompat.getRootWindowInsets(webView)
    if (rootInsets != null) {
      update(rootInsets)
    } else {
      apply()
    }
  }

  private fun update(insets: WindowInsetsCompat) {
    val bars = insets.getInsets(
      WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
    )
    val keyboardVisible = insets.isVisible(WindowInsetsCompat.Type.ime())
    onImeVisibilityChanged(keyboardVisible)
    val position = IntArray(2)
    webView.getLocationOnScreen(position)
    val availableHeight = if (keyboardVisible) {
      val keyboardTop = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        activity.windowManager.currentWindowMetrics.bounds.bottom -
          insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
      } else {
        // Before WindowMetrics, the visible frame already excludes the IME.
        val frame = Rect()
        webView.getWindowVisibleDisplayFrame(frame)
        frame.bottom
      }
      // Some WebViews resize themselves; min prevents subtracting the IME twice.
      minOf(webView.height, keyboardTop - position[1]).coerceAtLeast(0)
    } else webView.height
    val density = activity.resources.displayMetrics.density
    fun dp(px: Int) = px / density
    val viewportLine = if (availableHeight > 0) {
      "r.style.setProperty('--native-viewport-height','${dp(availableHeight)}px');"
    } else ""
    val nextScript = "(()=>{if(window!==window.top)return;" +
      "const apply=()=>{const r=document.documentElement;if(!r)return false;" +
      "r.dataset.imeVisible='$keyboardVisible';" +
      "r.style.setProperty('--safe-top','${dp(bars.top)}px');" +
      "r.style.setProperty('--safe-bottom','${dp(if (keyboardVisible) 0 else bars.bottom)}px');" +
      "r.style.setProperty('--safe-left','${dp(bars.left)}px');" +
      "r.style.setProperty('--safe-right','${dp(bars.right)}px');" +
      viewportLine +
      "return true;};" +
      "if(!apply()){const o=new MutationObserver(()=>{if(apply())o.disconnect();});" +
      "o.observe(document,{childList:true});" +
      "document.addEventListener('DOMContentLoaded',()=>{apply();o.disconnect();},{once:true});}})()"
    if (nextScript != script) {
      script = nextScript
      registerDocumentStartScript(nextScript)
    }
    apply()
  }

  private fun registerDocumentStartScript(js: String) {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return
    documentStartScript?.remove()
    documentStartScript = WebViewCompat.addDocumentStartJavaScript(webView, js, setOf("*"))
  }

  fun apply() {
    script?.let { webView.evaluateJavascript(it, null) }
  }

  fun dispose() {
    webView.removeCallbacks(reapply)
    webView.removeOnLayoutChangeListener(layoutListener)
    ViewCompat.setOnApplyWindowInsetsListener(webView, null)
    documentStartScript?.remove()
    documentStartScript = null
  }
}
