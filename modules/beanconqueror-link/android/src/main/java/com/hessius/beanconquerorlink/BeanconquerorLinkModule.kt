package com.hessius.beanconquerorlink

import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val BEANCONQUEROR = "com.beanconqueror.app"

/**
 * Opens a Beanconqueror link without leaving the link behind as what started it.
 *
 * Android keeps the intent that started an app's screen and hands it over again
 * whenever it has to recreate that screen. Beanconqueror imports whatever link
 * it is handed, so a brew that started it was imported once more each time
 * (#325). Started from its own icon first, it gets the link as a second intent,
 * which Android delivers once.
 */
class BeanconquerorLinkModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BeanconquerorLink")

    AsyncFunction("open") { url: String ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      val start = activity.packageManager.getLaunchIntentForPackage(BEANCONQUEROR)
        ?: return@AsyncFunction false
      val link = Intent(Intent.ACTION_VIEW, Uri.parse(url))
        .setPackage(BEANCONQUEROR)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      activity.startActivities(arrayOf(start, link))
      return@AsyncFunction true
    }
  }
}
