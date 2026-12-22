package org.egov.asset.localfix;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.module.SimpleModule;
import com.fasterxml.jackson.datatype.jsr310.deser.LocalDateTimeDeserializer;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.web.client.RestTemplate;

import java.io.IOException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.TimeZone;

/**
 * Local add-on picked up by asset-services' component scan of org.egov.asset (loaded via loader.path).
 * Accepts a raw epoch-millisecond number for LocalDateTime (asset-calculator's format) and otherwise
 * behaves exactly like the standard Jackson deserializer. Nothing else is changed.
 */
@Configuration
public class EpochMillisLocalDateTimeFix implements BeanPostProcessor {

    @Override
    public Object postProcessAfterInitialization(Object bean, String beanName) {
        if (bean instanceof ObjectMapper) {
            patch((ObjectMapper) bean);
        } else if (bean instanceof RestTemplate) {
            for (HttpMessageConverter<?> c : ((RestTemplate) bean).getMessageConverters()) {
                if (c instanceof MappingJackson2HttpMessageConverter) {
                    patch(((MappingJackson2HttpMessageConverter) c).getObjectMapper());
                }
            }
        }
        return bean;
    }

    private static void patch(ObjectMapper mapper) {
        SimpleModule m = new SimpleModule("epochMillisLocalDateTime");
        m.addDeserializer(LocalDateTime.class, new Epoch());
        mapper.registerModule(m);
    }

    static class Epoch extends JsonDeserializer<LocalDateTime> {
        private final LocalDateTimeDeserializer std = LocalDateTimeDeserializer.INSTANCE;

        @Override
        public LocalDateTime deserialize(JsonParser p, DeserializationContext ctxt) throws IOException {
            if (p.currentToken() == JsonToken.VALUE_NUMBER_INT) {
                ZoneId zone = TimeZone.getDefault().toZoneId();
                return LocalDateTime.ofInstant(Instant.ofEpochMilli(p.getLongValue()), zone);
            }
            return std.deserialize(p, ctxt);
        }
    }
}
