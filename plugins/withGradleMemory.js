/**
 * Gives the Android (Gradle) build more memory: 4 GB heap and 1 GB Metaspace.
 * The GitHub build ran out of Metaspace with the template default (512 MB).
 * Written into android/gradle.properties on every `expo prebuild`.
 */
const { withGradleProperties } = require('expo/config-plugins');

const JVM_ARGS = '-Xmx4096m -XX:MaxMetaspaceSize=1024m -Dfile.encoding=UTF-8';

module.exports = function withGradleMemory(config) {
  return withGradleProperties(config, (c) => {
    const props = c.modResults;
    const existing = props.find((p) => p.type === 'property' && p.key === 'org.gradle.jvmargs');
    if (existing) existing.value = JVM_ARGS;
    else props.push({ type: 'property', key: 'org.gradle.jvmargs', value: JVM_ARGS });
    return c;
  });
};
