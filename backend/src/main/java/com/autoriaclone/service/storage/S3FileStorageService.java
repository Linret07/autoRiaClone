package com.autoriaclone.service.storage;

import com.autoriaclone.config.FeatureFlagsProperties;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;

import java.io.IOException;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
@ConditionalOnProperty(name = "app.features.storage.provider", havingValue = "s3")
public class S3FileStorageService implements FileStorageService {

    private final FeatureFlagsProperties features;
    private S3Client s3Client;

    @PostConstruct
    void initializeClient() {
        var builder = S3Client.builder()
                .region(Region.of(features.getStorage().getAwsRegion()));

        String accessKey = features.getStorage().getAccessKey();
        String secretKey = features.getStorage().getSecretKey();

        if (accessKey != null && !accessKey.isBlank() && secretKey != null && !secretKey.isBlank()) {
            builder.credentialsProvider(
                    StaticCredentialsProvider.create(AwsBasicCredentials.create(accessKey.trim(), secretKey.trim()))
            );
            log.info("[AWS S3] Initialized S3Client with explicit credentials for region '{}'",
                    features.getStorage().getAwsRegion());
        } else {
            builder.credentialsProvider(DefaultCredentialsProvider.create());
            log.info("[AWS S3] Initialized S3Client with DefaultCredentialsProvider for region '{}'",
                    features.getStorage().getAwsRegion());
        }

        s3Client = builder.build();
    }

    @Override
    public String save(MultipartFile file) throws IOException {
        if (file == null || file.isEmpty()) {
            throw new IOException("Uploaded file is empty");
        }
        String bucket = features.getStorage().getS3Bucket();
        String region = features.getStorage().getAwsRegion();
        String key = "ads/" + UUID.randomUUID() + extensionOf(file.getOriginalFilename());

        try {
            PutObjectRequest request = PutObjectRequest.builder()
                    .bucket(bucket)
                    .key(key)
                    .contentType(file.getContentType())
                    .contentLength(file.getSize())
                    .build();
            s3Client.putObject(request, RequestBody.fromInputStream(file.getInputStream(), file.getSize()));
        } catch (RuntimeException e) {
            throw new IOException("Не вдалося завантажити файл в AWS S3", e);
        }

        log.info("[AWS S3] Uploaded file '{}' ({} bytes) into bucket '{}' (region: {})",
                key, file.getSize(), bucket, region);
        return String.format("https://%s.s3.%s.amazonaws.com/%s", bucket, region, key);
    }

    private String extensionOf(String filename) {
        if (filename == null) return "";
        int dot = filename.lastIndexOf('.');
        return dot >= 0 ? filename.substring(dot).toLowerCase() : "";
    }
}
