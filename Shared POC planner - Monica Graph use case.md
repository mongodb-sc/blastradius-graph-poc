# Project POC for Monica Graph Use case

**Blast radius** is the scope of systems, data, and operations that could be affected after a single point of compromise — a breached identity, a vulnerable server, or an exploited CVE. This application lets you explore that concept using MongoDB Atlas Search, Vector Search, `$graphLookup`, and `$rankFusion` across a realistic enterprise infrastructure model.

Built with **React + TypeScript**, **Express**, and the **MongoDB Node.js driver**.
General flow of the user’s interaction with the app should be like this:

## 1\. Navigate to the **\*\*Setup\*\*** page

## 2\. Enter your MongoDB Atlas connection URI and database name

## 3\. Select your **\*\*Embedding Provider\*\*** (VoyageAI or OpenAI) and enter the corresponding API key

## 4\. **\*\*Test Connection\*\*** — verifies MongoDB connectivity and validates the embedding API key against the selected provider

## 5\. **\*\*Seed Database\*\*** — loads 30 sample infrastructure assets with vector embeddings

## 6\. **\*\*Seed Collections\*\*** — generates 9 interlinked security collections (users, devices, networks, etc.)

## 7\. **\*\*Create Indexes\*\*** — builds regular, Atlas Search, and Vector Search indexes (auto-detects and recreates vector indexes on dimension mismatch when switching providers)

## 8\. **\*\*Generate Event Embeddings\*\*** — creates embeddings for login events using the selected provider and model

## 9\. Navigate to the **\*\*Search\*\*** page to explore synthetic data created by the above process based on the reference csv

## 

## Current State stats:

1. The file “dependency-info_1_masked.csv” has sample data that we want to utilize for the dataset.  
2. We want to design this app based on the synthetic data for a blast radius scenario to understand the impact based on the field names and how they are connected in the synthetic example

3. The database backend for this POC should be a MongoDB Atlas Cluster

4. We want to use atlas search, $graphlookup, voyage AI embeddings, and vector search, hybrid search with rank fusion to show this blast radius demo

5. POC planner reference UI:

Setup page should have the following fields for the user to supply:

- MongoDB URI (password sensitive fonts)  
- Database Name  
- Embedding Provider choice, either VoyageAI or OpenAI  
  - Embedding Provider’s API key (password sensitive)  
- Button to Test / Establish Connections/API keys  
- Button to Seed Database & Collections (synthetic data & with embeddings)  
- Button to Create Indexes & Atlas Search Indexes

