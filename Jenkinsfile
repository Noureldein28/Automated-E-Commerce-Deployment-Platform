pipeline {
    agent any

    environment {
        REGISTRY       = "${env.DOCKER_REGISTRY ?: 'docker.io/youssifnader'}"
        IMAGE_TAG      = "${env.BUILD_NUMBER}-${env.GIT_COMMIT ? env.GIT_COMMIT.take(7) : 'dev'}"
        BACKEND_IMAGE  = "${env.REGISTRY}/ecommerce-backend:${env.IMAGE_TAG}"
        FRONTEND_IMAGE = "${env.REGISTRY}/ecommerce-frontend:${env.IMAGE_TAG}"
        K8S_NAMESPACE  = 'ecommerce-prod'
    }

    options {
        timeout(time: 30, unit: 'MINUTES')
        buildDiscarder(logRotator(numToKeepStr: '10'))
        disableConcurrentBuilds()
    }

    stages {
        stage('Install Dependencies') {
            parallel {
                stage('Backend')  { steps { dir('backend')  { sh 'npm ci' } } }
                stage('Frontend') { steps { dir('frontend') { sh 'npm ci' } } }
            }
        }

        stage('Code Quality & Tests') {
            parallel {
                stage('Backend Tests') {
                    steps { dir('backend') { sh 'npx prisma generate && npm test' } }
                }
                stage('Frontend Type Check') {
                    steps { dir('frontend') { sh 'npx tsc --noEmit' } }
                }
            }
        }

        stage('Build Docker Images') {
            steps {
                sh """
                    docker build -t ${BACKEND_IMAGE}  -t ${REGISTRY}/ecommerce-backend:latest  ./backend
                    docker build -t ${FRONTEND_IMAGE} -t ${REGISTRY}/ecommerce-frontend:latest ./frontend
                """
            }
        }

        stage('Push Images to Docker Hub') {
            steps {
                withCredentials([usernamePassword(credentialsId: 'docker-registry-credentials',
                                                  usernameVariable: 'DOCKER_USER',
                                                  passwordVariable: 'DOCKER_PASS')]) {
                    sh 'echo "$DOCKER_PASS" | docker login -u "$DOCKER_USER" --password-stdin'
                    sh """
                        docker push ${BACKEND_IMAGE}
                        docker push ${REGISTRY}/ecommerce-backend:latest
                        docker push ${FRONTEND_IMAGE}
                        docker push ${REGISTRY}/ecommerce-frontend:latest
                    """
                }
            }
        }

        stage('Deploy to Kubernetes') {
            steps {
                withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG')]) {
                    dir('infrastructure/kubernetes') {
                        sh """
                            kustomize edit set image \
                              docker.io/myorg/ecommerce-backend=${BACKEND_IMAGE} \
                              docker.io/myorg/ecommerce-frontend=${FRONTEND_IMAGE}
                        """
                        script { env.DEPLOYED = 'true' }
                        sh """
                            kubectl apply -k .
                            kubectl -n ${K8S_NAMESPACE} rollout status deployment/backend-deployment  --timeout=300s
                            kubectl -n ${K8S_NAMESPACE} rollout status deployment/frontend-deployment --timeout=300s
                        """
                    }
                }
            }
        }

        stage('Post-Deployment Health Probe') {
            steps {
                withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG')]) {
                    retry(5) {
                        sleep 5
                        sh "kubectl -n ${K8S_NAMESPACE} exec deploy/backend-deployment -- curl -sf http://localhost:5000/health"
                    }
                }
            }
        }
    }

    post {
        success {
            echo "🎉 Deployed ${IMAGE_TAG} to Kubernetes successfully."
        }
        failure {
            script {
                if (env.DEPLOYED == 'true') {
                    echo "🚨 Deployment failed — rolling back Kubernetes deployments..."
                    withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG')]) {
                        sh """
                            kubectl -n ${K8S_NAMESPACE} rollout undo deployment/backend-deployment  || true
                            kubectl -n ${K8S_NAMESPACE} rollout undo deployment/frontend-deployment || true
                        """
                    }
                } else {
                    echo "Failure happened before deployment — nothing to roll back."
                }
            }
        }
        cleanup {
            cleanWs notFailBuild: true
        }
    }
}
