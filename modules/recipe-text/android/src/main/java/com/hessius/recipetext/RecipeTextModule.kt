package com.hessius.recipetext

import android.content.ActivityNotFoundException
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import androidx.core.content.FileProvider
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/** Reads the text in a picture or a PDF with ML Kit's bundled model. Both stay on the phone. */
class RecipeTextModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private lateinit var camera: AppContextActivityResultLauncher<CameraRequest, Boolean>

  override fun definition() = ModuleDefinition {
    Name("RecipeText")

    RegisterActivityContracts {
      camera = registerForActivityResult(CameraContract()) { _, _ -> }
    }

    AsyncFunction("recognise") { uri: Uri, promise: Promise ->
      val image = try {
        InputImage.fromFilePath(context, uri)
      } catch (cause: Exception) {
        promise.reject(UnreadablePictureException(cause))
        return@AsyncFunction
      }

      val recogniser = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      recogniser.process(image)
        .addOnSuccessListener { result -> promise.resolve(linesOf(result, image)) }
        .addOnFailureListener { cause -> promise.reject(UnreadablePictureException(cause)) }
        .addOnCompleteListener { recogniser.close() }
    }

    /**
     * Every page is drawn and read as a picture, because Android's own reader
     * hands out a PDF's text only from Android 15, and a scanned one has none.
     */
    AsyncFunction("recogniseDocument") { uri: Uri, mostPages: Int ->
      val recogniser = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      try {
        val file = context.contentResolver.openFileDescriptor(uri, "r")
          ?: throw UnreadablePictureException(null)
        file.use { descriptor ->
          PdfRenderer(descriptor).use { document ->
            val pages = (0 until minOf(document.pageCount, mostPages)).map { index ->
              val bitmap = document.openPage(index).use { page -> draw(page) }
              try {
                val image = InputImage.fromBitmap(bitmap, 0)
                // Off the main thread already, as every AsyncFunction is.
                linesOf(Tasks.await(recogniser.process(image)), image)
              } finally {
                bitmap.recycle()
              }
            }
            mapOf("pages" to pages, "pageCount" to document.pageCount)
          }
        }
      } catch (cause: CodedException) {
        throw cause
      } catch (cause: Exception) {
        // A locked file is a SecurityException, a broken one an IOException.
        throw UnreadablePictureException(cause)
      } finally {
        recogniser.close()
      }
    }

    /**
     * Android only. expo-image-picker opens the camera only once CAMERA is in the
     * manifest and granted, and declaring it there stops the BrewMind browser's
     * own camera from opening. Asking the camera app needs neither.
     */
    AsyncFunction("takePhoto") Coroutine { ->
      val folder = File(context.cacheDir, "recipe-photos").apply { mkdirs() }
      val file = File.createTempFile("photo", ".jpg", folder)
      val shared = FileProvider.getUriForFile(
        context, "${context.packageName}.RecipePhotoFileProvider", file
      )
      val taken = try {
        camera.launch(CameraRequest(shared.toString()))
      } catch (cause: ActivityNotFoundException) {
        file.delete()
        throw NoCameraAppException(cause)
      }
      if (taken && file.length() > 0) {
        return@Coroutine Uri.fromFile(file).toString()
      }
      file.delete()
      return@Coroutine null
    }
  }
}

/** The page's own shape, 2400 pixels along its longer side, on white. */
private fun draw(page: PdfRenderer.Page): Bitmap {
  val scale = 2400f / maxOf(page.width, page.height, 1)
  val bitmap = Bitmap.createBitmap(
    maxOf(1, (page.width * scale).toInt()), maxOf(1, (page.height * scale).toInt()),
    Bitmap.Config.ARGB_8888
  )
  // A page is drawn on nothing, and black on nothing reads as black on black.
  bitmap.eraseColor(Color.WHITE)
  page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
  return bitmap
}

private fun linesOf(result: Text, image: InputImage): List<Map<String, Any>> {
  val sideways = image.rotationDegrees % 180 != 0
  val width = (if (sideways) image.height else image.width).toDouble()
  val height = (if (sideways) image.width else image.height).toDouble()
  return result.textBlocks.flatMap { it.lines }.mapNotNull { line ->
    val box = line.boundingBox ?: return@mapNotNull null
    mapOf(
      "text" to line.text,
      "x" to box.left / width,
      "y" to box.top / height,
      "width" to box.width() / width,
      "height" to box.height() / height
    )
  }
}

internal class UnreadablePictureException(cause: Throwable?) :
  CodedException("The picture could not be read", cause)

internal class NoCameraAppException(cause: Throwable?) :
  CodedException("No camera app is installed", cause)
