// The bridge to Mozilla's translation engine. Text crosses it as UTF-8 bytes,
// because JNI strings cannot hold every character. Nothing here logs text.
#include <jni.h>

#include <map>
#include <memory>
#include <string>
#include <vector>

#include "common/logging.h"
#include "translator/parser.h"
#include "translator/response.h"
#include "translator/response_options.h"
#include "translator/service.h"

namespace bergamot = marian::bergamot;

namespace {

std::unique_ptr<bergamot::BlockingService> service;
std::map<std::string, std::shared_ptr<bergamot::TranslationModel>> models;

std::string read(JNIEnv *env, jbyteArray bytes) {
  std::string text(env->GetArrayLength(bytes), '\0');
  env->GetByteArrayRegion(bytes, 0, text.size(), reinterpret_cast<jbyte *>(&text[0]));
  return text;
}

std::shared_ptr<bergamot::TranslationModel> load(const std::string &config) {
  auto found = models.find(config);
  if (found != models.end()) return found->second;
  auto options = bergamot::parseOptionsFromString(config);
  auto model = std::make_shared<bergamot::TranslationModel>(options);
  models[config] = model;
  return model;
}

}  // namespace

extern "C" JNIEXPORT jobjectArray JNICALL
Java_expo_modules_translator_Engine_translate(JNIEnv *env, jobject, jobjectArray configs, jobjectArray lines) {
  try {
    // A bad model file must surface as an error, not end the app.
    marian::setThrowExceptionOnAbort(true);
    if (!service) service = std::make_unique<bergamot::BlockingService>(bergamot::BlockingService::Config{});

    std::vector<std::shared_ptr<bergamot::TranslationModel>> route;
    for (jsize i = 0; i < env->GetArrayLength(configs); i++) {
      auto config = static_cast<jbyteArray>(env->GetObjectArrayElement(configs, i));
      route.push_back(load(read(env, config)));
      env->DeleteLocalRef(config);
    }

    const jsize count = env->GetArrayLength(lines);
    std::vector<std::string> sources;
    for (jsize i = 0; i < count; i++) {
      auto line = static_cast<jbyteArray>(env->GetObjectArrayElement(lines, i));
      sources.push_back(read(env, line));
      env->DeleteLocalRef(line);
    }

    const std::vector<bergamot::ResponseOptions> options(count);
    // Two models go through English, as each only translates to or from it.
    auto responses = route.size() == 2
                         ? service->pivotMultiple(route[0], route[1], std::move(sources), options)
                         : service->translateMultiple(route.at(0), std::move(sources), options);

    jobjectArray result = env->NewObjectArray(count, env->FindClass("[B"), nullptr);
    for (jsize i = 0; i < count; i++) {
      const std::string &text = responses.at(i).target.text;
      jbyteArray bytes = env->NewByteArray(text.size());
      env->SetByteArrayRegion(bytes, 0, text.size(), reinterpret_cast<const jbyte *>(text.data()));
      env->SetObjectArrayElement(result, i, bytes);
      env->DeleteLocalRef(bytes);
    }
    return result;
  } catch (...) {
    // Unfinished requests stay queued and write into this call's memory when
    // they run, so nothing of this engine may be used again.
    service.reset();
    models.clear();
    env->ThrowNew(env->FindClass("java/lang/RuntimeException"), "Translation failed");
    return nullptr;
  }
}

extern "C" JNIEXPORT void JNICALL Java_expo_modules_translator_Engine_release(JNIEnv *, jobject) {
  models.clear();
  service.reset();
}
